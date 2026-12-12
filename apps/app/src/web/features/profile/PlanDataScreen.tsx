import type {
  PlanReadinessResult,
  ProfileOptionalItem,
  ProfilePatch,
  ProfileRequiredItem,
  ProfileTemperatureItem,
} from '@run-planner/contracts';
import {
  ArcRing,
  Button,
  Card,
  Pill,
  StickyActionBar,
  StickyHeader,
  formatNumberVi,
} from '@run-planner/ui';
import { useEffect, useId, useRef, useState, type MouseEventHandler, type ReactNode } from 'react';
import { raceDistances } from '../../lib/race-format';
import { ProfileForm, type ProfileFormKind } from './ProfileForms';
import { profileApi } from './api';
import { formatObservation, itemNames, sources, supplements } from './profile-text';

type Item = ProfileRequiredItem | ProfileOptionalItem | ProfileTemperatureItem;

const groups: { title: string; codes: Item['code'][] }[] = [
  { title: 'Race', codes: ['race', 'race_forecast'] },
  { title: 'Lịch sử tập', codes: ['weekly_km', 'weekly_run_count', 'longest_run'] },
  { title: 'Thành tích và nhịp tim', codes: ['benchmark', 'heart_rate', 'resting_hr'] },
  { title: 'Cuộc sống và cơ thể', codes: ['availability', 'gym', 'pain', 'injury', 'par_q'] },
  {
    title: 'Không bắt buộc, giúp plan chính xác hơn',
    codes: ['night_hrv', 'sleep', 'run_checkin', 'shoe_distance', 'personal_best'],
  },
];

const forms: Partial<Record<Item['code'], ProfileFormKind>> = {
  race: 'race',
  availability: 'availability',
  gym: 'gym',
  injury: 'injury',
  par_q: 'par_q',
};

const actionNames: Record<Item['code'], string> = {
  ...itemNames,
  race: 'cự ly, ngày giờ và tổng leo dốc',
  availability: 'ngày chạy được, thời gian tối đa',
  gym: 'lịch gym',
  injury: 'chấn thương 6 tháng',
  par_q: 'bảng câu hỏi sức khoẻ PAR-Q+',
};

const statuses = {
  ok: { label: 'Đủ', tone: 'good' },
  missing: { label: 'Thiếu', tone: 'err' },
  expired: { label: 'Cần cập nhật', tone: 'warn' },
} as const;

const actions = {
  blocked: 'Lập plan',
  ready: 'Lập plan',
  benchmark_pending: 'Xếp buổi test',
  easy_only: 'Lập plan chạy nhẹ',
} as const;

function ItemRow({
  item,
  value,
  form,
  optional,
}: {
  item: Item;
  value?: string;
  form?: ReactNode;
  optional: boolean;
}) {
  const status =
    optional && item.status === 'missing'
      ? { label: 'Không bắt buộc', tone: 'neutral' as const }
      : statuses[item.status];
  const details = [
    value,
    item.source && sources[item.source],
    item.observedAt && `Ghi nhận ${formatObservation(item.observedAt)}`,
    item.expiresAt && `Hạn dùng ${formatObservation(item.expiresAt)}`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <li className="list-none border-b border-hairline py-3 last:border-b-0">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="m-0 text-sm font-bold">{itemNames[item.code]}</h3>
          {details && <p className="m-0 text-[13px] leading-relaxed text-ink-2">{details}</p>}
          {item.status !== 'ok' && (
            <p className="mt-0.5 mb-0 text-[13px] leading-relaxed text-ink-2">
              {supplements[item.supplement]}
            </p>
          )}
        </div>
        <Pill tone={status.tone} className="shrink-0">
          {status.label}
        </Pill>
      </div>
      {form}
    </li>
  );
}

const raceKilometers = new Intl.NumberFormat('vi-VN', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function formatRaceDistance(distanceM: number) {
  return (
    raceDistances.find(({ value }) => Number(value) === distanceM)?.label ??
    `${raceKilometers.format(distanceM / 1000)} km`
  );
}

function measurement(data: PlanReadinessResult, code: Item['code'], race?: ProfilePatch['race']) {
  if (code === 'race' && race) {
    return `${formatRaceDistance(race.distanceM)} · ${formatObservation(race.date)} · ${race.startTime} · ${formatNumberVi(race.elevationGainM)} m leo dốc`;
  }
  if (code === 'race_forecast' && data.raceTemperatureC !== null) {
    return `${formatNumberVi(data.raceTemperatureC)} °C`;
  }
  if (code === 'heart_rate') {
    const { lthr, measuredHrMax } = data.heartRate;
    if (lthr !== undefined) return `LTHR ${formatNumberVi(lthr)} nhịp/phút`;
    if (measuredHrMax !== undefined) return `HRmax ${formatNumberVi(measuredHrMax)} nhịp/phút`;
  }
  if (code === 'benchmark' && data.benchmark) {
    return formatRaceDistance(data.benchmark.distanceM);
  }
}

export function PlanDataScreen({
  attemptId,
  proposedRace,
  onSaveRace,
  onContinue,
  backHref,
  backLabel,
  onBackClick,
}: {
  attemptId: string;
  proposedRace?: Pick<NonNullable<ProfilePatch['race']>, 'date' | 'distanceM'>;
  onSaveRace: (race: NonNullable<ProfilePatch['race']>) => void;
  onContinue: (race: ProfilePatch['race']) => void;
  backHref: string;
  backLabel: string;
  onBackClick: MouseEventHandler<HTMLAnchorElement>;
}) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof profileApi.get>>>();
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const mounted = useRef(false);
  const blockerId = useId();
  const painId = useId();

  useEffect(() => {
    mounted.current = true;
    const request = new AbortController();
    void profileApi.get(attemptId, request.signal).then((value) => {
      if (!request.signal.aborted) setResult(value);
    });
    return () => {
      mounted.current = false;
      request.abort();
    };
  }, [attemptId, retry]);

  async function save(patch: ProfilePatch) {
    if (saving.current) return 'Đang lưu mục khác. Hãy thử lại.';
    saving.current = true;
    setBusy(true);
    const updated = await profileApi.save(attemptId, patch);
    saving.current = false;
    if (!mounted.current) return;
    setBusy(false);
    if (!updated.data) return updated.error;
    setResult(updated);
    if (patch.race) onSaveRace(patch.race);
  }

  const data = result?.data;
  const race = data?.saved.race;
  const raceNeedsSave = Boolean(
    proposedRace &&
    (proposedRace.date !== race?.date || proposedRace.distanceM !== race?.distanceM),
  );
  const blocked = data?.decision === 'blocked' || raceNeedsSave;
  const missing = data?.requiredItems.filter(({ status }) => status !== 'ok') ?? [];
  const blockers = missing
    .filter(
      ({ code }) =>
        code !== 'benchmark' && (code !== 'heart_rate' || data?.advisory !== 'CONSULT_DOCTOR'),
    )
    .map(({ code }) => itemNames[code]);
  if (raceNeedsSave && !blockers.includes(itemNames.race)) blockers.unshift(itemNames.race);
  const count = data ? data.requiredItems.length - missing.length : 0;
  const items = new Map<Item['code'], Item>(
    data
      ? [...data.requiredItems, data.raceTemperature, ...data.optionalItems].map((item) => [
          item.code,
          item,
        ])
      : [],
  );

  function formFor(code: Item['code']) {
    if (code === 'pain') {
      return (
        <a
          className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-cobalt"
          href={`#${painId}`}
        >
          Xác nhận mức đau
        </a>
      );
    }
    const kind = forms[code];
    if (!kind) return null;
    return (
      <details open={raceNeedsSave && code === 'race' ? true : undefined}>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-cobalt">
          {items.get(code)?.status === 'ok' ? 'Cập nhật' : 'Bổ sung'} {actionNames[code]}
        </summary>
        <ProfileForm
          kind={kind}
          initialValues={data?.saved}
          proposedRace={raceNeedsSave ? proposedRace : undefined}
          busy={busy}
          save={save}
        />
      </details>
    );
  }

  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-[640px] flex-col">
      <StickyHeader backHref={backHref} backLabel={backLabel} onBackClick={onBackClick} />
      <main className="flex min-w-0 grow flex-col gap-4 px-5 pt-5 tabular-nums [&_input]:scroll-mb-28 [&_select]:scroll-mb-28 [&_summary]:scroll-mb-28 [&_button]:scroll-mb-28">
        <header>
          <p className="m-0 text-sm text-ink-2">Kiểm tra các mục bắt buộc trước khi lập plan</p>
          <h1 className="mt-1 mb-0 text-[30px] font-bold">Dữ liệu lập plan</h1>
        </header>
        {!result && <p role="status">Đang tải dữ liệu lập plan…</p>}
        {result?.error && (
          <Card as="div">
            <p role="alert" className="m-0 text-err">
              {result.error}
            </p>
            <Button
              variant="secondary"
              onClick={() => {
                setResult(undefined);
                setRetry((value) => value + 1);
              }}
            >
              Thử lại
            </Button>
          </Card>
        )}
        {data && (
          <>
            <section
              aria-label="Tình trạng dữ liệu"
              className="on-cobalt flex items-start gap-3 rounded-[20px] bg-cobalt p-[18px] text-on-tint"
            >
              <ArcRing
                label="Mục bắt buộc đã đủ"
                value={count}
                max={data.requiredItems.length}
                centerText={`${formatNumberVi(count)}/${formatNumberVi(data.requiredItems.length)}`}
                subText="bắt buộc"
                size={100}
                className="[&_.stroke-cobalt]:stroke-on-tint [&_.stroke-track]:stroke-on-cobalt-line [&_.text-ink-2]:text-on-tint"
              />
              <div id={blockerId} aria-live="polite" className="min-w-0 self-center">
                <p className="m-0 text-xs font-bold tracking-wider uppercase">
                  {blocked ? 'Chưa lập plan được' : actions[data.decision]}
                </p>
                {blocked ? (
                  <p className="mt-1 mb-0 text-sm leading-relaxed">
                    Cần bổ sung hoặc cập nhật {blockers.join(', ')}.
                  </p>
                ) : data.decision === 'benchmark_pending' ? (
                  <p className="mt-1 mb-0 text-sm leading-relaxed">
                    Cần một mốc hợp lệ để lập plan đầy đủ.
                  </p>
                ) : (
                  <p className="mt-1 mb-0 text-sm leading-relaxed">
                    Đã đủ dữ liệu cho phương án này.
                  </p>
                )}
              </div>
            </section>
            {data.advisory === 'CONSULT_DOCTOR' && (
              <p
                role="status"
                className="m-0 rounded-xl bg-warn-bg p-3 text-sm font-semibold text-warn"
              >
                PAR-Q+ có câu trả lời “Có”. Hãy hỏi bác sĩ trước khi tập. App chỉ lập plan chạy nhẹ.
                {data.easyIntensity?.method === 'rpe' && ' Cảm nhận gắng sức 2–3/10.'}
              </p>
            )}
            {groups.map(({ title, codes }) => (
              <Card key={title} title={title} className="gap-1">
                <ul role="list" className="m-0 p-0">
                  {codes.map((code) => {
                    const item = items.get(code);
                    return (
                      item && (
                        <ItemRow
                          key={code}
                          item={item}
                          optional={data.optionalItems.some((optional) => optional.code === code)}
                          value={measurement(data, code, race)}
                          form={formFor(code)}
                        />
                      )
                    );
                  })}
                </ul>
                {codes.includes('benchmark') && (
                  <details className="border-t border-hairline">
                    <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-cobalt">
                      Xác nhận activity hết sức
                    </summary>
                    <ProfileForm kind="effort" save={save} busy={busy} />
                  </details>
                )}
              </Card>
            ))}
            <div id={painId} className="scroll-mt-20 pb-2">
              <Card title="Đau hiện tại">
                <ProfileForm kind="pain" save={save} busy={busy} />
              </Card>
            </div>
            <StickyActionBar className="z-[1] -mx-5 mt-auto">
              <Button
                fullWidth
                className="min-h-[52px] disabled:bg-subtle disabled:text-ink-2 disabled:opacity-100"
                disabled={blocked || busy}
                aria-describedby={blockerId}
                onClick={() => onContinue(race)}
              >
                {blocked
                  ? `Lập plan · còn thiếu ${formatNumberVi(blockers.length)} mục`
                  : actions[data.decision]}
              </Button>
            </StickyActionBar>
          </>
        )}
      </main>
    </div>
  );
}
