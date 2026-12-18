import type {
  PlanReadinessResult,
  ProfileOptionalItem,
  ProfilePatch,
  ProfileRequiredItem,
  ProfileTemperatureItem,
} from '@run-planner/contracts';
import {
  Button,
  Card,
  IconCalendar,
  IconPulse,
  ListGroup,
  ListRow,
  Pill,
  Segmented,
  Sheet,
  StickyActionBar,
  StickyHeader,
  formatNumberVi,
} from '@run-planner/ui';
import { useEffect, useId, useRef, useState, type MouseEventHandler } from 'react';
import { formatRaceElevation, raceDistances } from '../../lib/race-format';
import { ProfileForm, type ProfileFormKind } from './ProfileForms';
import { profileApi } from './api';
import { formatObservation, itemNames, sources, supplements } from './profile-text';

type Item = ProfileRequiredItem | ProfileOptionalItem | ProfileTemperatureItem;

const groups: { title: string; codes: Item['code'][] }[] = [
  { title: 'Race', codes: ['race', 'race_forecast'] },
  { title: 'Lịch sử tập', codes: ['weekly_km', 'weekly_run_count', 'longest_run'] },
  { title: 'Thành tích và nhịp tim', codes: ['benchmark', 'heart_rate', 'resting_hr'] },
  { title: 'Lịch tập', codes: ['availability', 'gym'] },
  { title: 'Sức khoẻ', codes: ['injury', 'par_q'] },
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

// Chế độ Cơ bản (T59): lịch sử và pace do người dùng tự khai.
const basicForms: Partial<Record<Item['code'], ProfileFormKind>> = {
  weekly_km: 'self_history',
  weekly_run_count: 'self_history',
  longest_run: 'self_history',
  benchmark: 'self_result',
};

const editorTitles: Partial<Record<ProfileFormKind, string>> = {
  effort: 'Xác nhận buổi hết sức',
  self_history: 'Lịch sử chạy 4 tuần',
  self_result: 'Kết quả chạy gần đây',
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
  onEdit,
  optional,
  waived,
}: {
  item: Item;
  value?: string;
  onEdit?: MouseEventHandler<HTMLButtonElement>;
  optional: boolean;
  waived: boolean;
}) {
  const status =
    waived && item.status !== 'ok'
      ? { label: 'Không cần', tone: 'neutral' as const }
      : optional && item.status === 'missing'
        ? { label: 'Không bắt buộc', tone: 'neutral' as const }
        : statuses[item.status];
  const details = (
    waived && item.status !== 'ok'
      ? [value, 'Không cần ở chế độ Cơ bản']
      : [
          value,
          item.source && sources[item.source],
          item.observedAt && `Ghi nhận ${formatObservation(item.observedAt)}`,
          item.expiresAt && `Hạn dùng ${formatObservation(item.expiresAt)}`,
          item.status !== 'ok' && supplements[item.supplement],
        ]
  )
    .filter(Boolean)
    .join(' · ');

  return (
    <ListRow
      title={<strong className="font-medium">{itemNames[item.code]}</strong>}
      description={details || undefined}
      value={<Pill tone={status.tone}>{status.label}</Pill>}
      icon={
        item.code === 'race' ? (
          <IconCalendar size={17} />
        ) : item.code === 'heart_rate' ? (
          <IconPulse size={17} />
        ) : undefined
      }
      onClick={onEdit}
    />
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

function measurement(
  data: PlanReadinessResult,
  code: Item['code'],
  race?: ProfilePatch['race'],
  self?: ProfilePatch['selfResult'],
) {
  if (code === 'race' && race) {
    return `${formatRaceDistance(race.distanceM)} · ${formatObservation(race.date)} · ${race.startTime} · ${formatRaceElevation(race)}`;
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
  if (code === 'benchmark' && data.planMode === 'basic' && self) {
    // T68: nói rõ vì sao kết quả đã nhập chưa thành mốc, thay vì chỉ hiện "Thiếu".
    const reason =
      !self.allOut || !self.flat
        ? 'chưa chạy hết sức trên đường phẳng'
        : 'đã quá 6 tuần, nhập lần chạy gần hơn hoặc bỏ qua';
    return `Kết quả ${formatRaceDistance(self.distanceM)} ngày ${formatObservation(self.date)} chưa dùng làm mốc: ${reason}`;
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
  const editorId = useId();
  const painCardId = useId();
  const editorTrigger = useRef<HTMLButtonElement>(null);
  const [editor, setEditor] = useState<ProfileFormKind>();
  const [painLevel, setPainLevel] = useState<number>();
  const [pendingMode, setPendingMode] = useState<PlanReadinessResult['planMode']>();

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
    if (patch.pain) setPainLevel(Math.max(0, ...Object.values(patch.pain.locations)));
  }

  async function saveEditor(patch: ProfilePatch) {
    const error = await save(patch);
    if (!error && mounted.current) setEditor(undefined);
    return error;
  }

  const data = result?.data;
  const race = data?.saved.race;
  const raceNeedsSave = Boolean(
    proposedRace &&
    (proposedRace.date !== race?.date || proposedRace.distanceM !== race?.distanceM),
  );
  const blocked = data?.decision === 'blocked' || raceNeedsSave;
  const basic = data?.planMode === 'basic';
  const waived = new Set<Item['code']>(data?.waived ?? []);
  const missing =
    data?.requiredItems.filter(({ code, status }) => status !== 'ok' && !waived.has(code)) ?? [];
  const blockerCodes = missing
    .filter(
      ({ code }) =>
        code !== 'benchmark' && (code !== 'heart_rate' || data?.advisory !== 'CONSULT_DOCTOR'),
    )
    .map(({ code }) => code);
  if (raceNeedsSave && !blockerCodes.includes('race')) blockerCodes.unshift('race');
  const blockers = blockerCodes.map((code) => itemNames[code]);
  const needed = data ? data.requiredItems.filter(({ code }) => !waived.has(code)).length : 0;
  const count = needed - missing.length;
  const pain = data?.requiredItems.find(({ code }) => code === 'pain');
  const items = new Map<Item['code'], Item>(
    data
      ? [...data.requiredItems, data.raceTemperature, ...data.optionalItems].map((item) => [
          item.code,
          item,
        ])
      : [],
  );

  const formFor = (code: Item['code']) => (basic ? basicForms[code] : undefined) ?? forms[code];
  const editorCode = groups.flatMap(({ codes }) => codes).find((code) => forms[code] === editor);
  const editorTitle = (editor && editorTitles[editor]) ?? (editorCode ? itemNames[editorCode] : '');

  function openEditor(kind: ProfileFormKind, button: HTMLButtonElement) {
    editorTrigger.current = button;
    setEditor(kind);
  }

  /** Nút cuối trang khi còn thiếu: đưa tới mục thiếu đầu tiên thay vì để người dùng tự tìm (T68). */
  function goToBlocker(button: HTMLButtonElement) {
    const code = blockerCodes[0];
    if (!code) return;
    const kind = code === 'pain' ? undefined : formFor(code);
    if (kind) {
      openEditor(kind, button);
      return;
    }
    const target =
      code === 'pain'
        ? document.getElementById(painCardId)
        : document.querySelector(`[data-codes~="${code}"]`);
    target?.scrollIntoView({ block: 'center' });
    target?.querySelector<HTMLElement>('input, select, button')?.focus({ preventScroll: true });
  }

  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-[820px] flex-col">
      <StickyHeader
        backHref={backHref}
        backLabel={backLabel}
        onBackClick={onBackClick}
        className="grid! grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] [&>a]:justify-self-start [&>a]:text-[15px]"
        aside={<h1 className="m-0 text-headline font-bold">Dữ liệu lập plan</h1>}
      />
      <main className="flex min-w-0 grow flex-col gap-4 px-4 pt-4 tabular-nums [&_input]:scroll-mb-28 [&_select]:scroll-mb-28 [&_button]:scroll-mb-28">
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
              className={`grid gap-3 rounded-[20px] p-[18px] ${blocked ? 'bg-warn-bg text-warn' : 'bg-good-bg text-good'}`}
            >
              <div id={blockerId} aria-live="polite" className="min-w-0">
                <h2 className="m-0 text-title-3 font-semibold">
                  {blocked
                    ? 'Chưa lập plan được'
                    : data.decision === 'ready'
                      ? 'Đủ dữ liệu, sẵn sàng tạo plan'
                      : actions[data.decision]}
                </h2>
                <p className="m-0 text-subhead text-ink">
                  {formatNumberVi(count)} trên {formatNumberVi(needed)} mục bắt buộc đã đủ
                </p>
                {blocked ? (
                  <p className="mt-1 mb-0 text-sm leading-relaxed">
                    Cần bổ sung hoặc cập nhật {blockers.join(', ')}.
                  </p>
                ) : data.decision === 'benchmark_pending' ? (
                  <p className="mt-1 mb-0 text-sm leading-relaxed">
                    Cần một mốc hợp lệ để lập plan đầy đủ.
                  </p>
                ) : null}
              </div>
              <progress
                aria-label="Mục bắt buộc đã đủ"
                value={count}
                max={needed}
                className="h-2 w-full overflow-hidden rounded-full bg-card [&::-moz-progress-bar]:bg-current [&::-webkit-progress-bar]:bg-card [&::-webkit-progress-value]:bg-current"
              />
            </section>
            <Card title="Chế độ lập plan">
              <Segmented
                label="Chế độ lập plan"
                hideLabel
                options={[
                  { value: 'basic', label: 'Cơ bản' },
                  { value: 'advanced', label: 'Nâng cao' },
                ]}
                value={pendingMode ?? data.planMode}
                disabled={busy}
                onChange={(planMode) => {
                  setPendingMode(planMode);
                  void save({ planMode }).then(() => {
                    if (mounted.current) setPendingMode(undefined);
                  });
                }}
              />
              <p className="m-0 text-footnote text-ink-2">
                {basic
                  ? 'Không cần đồng hồ hay nhịp tim. Bạn tự khai lịch sử chạy và pace, app ước lượng thận trọng.'
                  : 'Dùng dữ liệu Garmin, nhịp tim và buổi chạy hết sức để tính chính xác hơn.'}
              </p>
              {basic && proposedRace && (
                <p role="status" className="m-0 rounded-xl bg-warn-bg p-3 text-footnote text-warn">
                  Crazy mode cần chế độ Nâng cao: mốc đo bằng đồng hồ và HRmax. Ở chế độ Cơ bản, hãy
                  quay lại và lập plan thường.
                </p>
              )}
              {data.paceBasis !== 'benchmark' && (
                <p role="status" className="m-0 rounded-xl bg-subtle p-3 text-footnote text-ink-2">
                  Pace ước lượng từ kết quả bạn tự khai. Plan xếp buổi test xác nhận ở tuần 2.
                </p>
              )}
            </Card>
            {data.advisory === 'CONSULT_DOCTOR' && (
              <p
                role="status"
                className="m-0 rounded-xl bg-warn-bg p-3 text-sm font-semibold text-warn"
              >
                PAR-Q+ có câu trả lời “Có”. Hãy hỏi bác sĩ trước khi tập. App chỉ lập plan chạy nhẹ.
                {data.easyIntensity?.method === 'rpe' && ' Cảm nhận gắng sức 2–3/10.'}
              </p>
            )}
            <Card
              id={painCardId}
              title="Đau hiện tại"
              aside={
                pain && <Pill tone={statuses[pain.status].tone}>{statuses[pain.status].label}</Pill>
              }
            >
              <p className="m-0 text-headline font-semibold">
                7 ngày qua, bạn đau khi chạy ở mức nào?
              </p>
              {pain?.status === 'ok' && painLevel !== undefined && painLevel >= 3 && (
                <p className="m-0 rounded-xl bg-warn-bg p-3 text-footnote text-warn">
                  Đã ghi nhận mức đau từ 3/10.
                </p>
              )}
              <ProfileForm kind="pain" save={save} busy={busy} />
            </Card>
            {groups.map(({ title, codes }) => (
              <section key={title} className="grid gap-3" data-codes={codes.join(' ')}>
                <h2 className="m-0 px-1 text-title-3 font-semibold">{title}</h2>
                <ListGroup>
                  {codes.map((code) => {
                    const item = items.get(code);
                    const kind = formFor(code);
                    return (
                      item && (
                        <ItemRow
                          key={code}
                          item={item}
                          optional={
                            // T68: nhiệt độ race không chặn lập plan; thiếu thì chỉ bỏ hiệu chỉnh nhiệt.
                            code === 'race_forecast' ||
                            data.optionalItems.some((optional) => optional.code === code)
                          }
                          waived={waived.has(code)}
                          value={measurement(data, code, race, data.saved.selfResult)}
                          onEdit={
                            kind ? (event) => openEditor(kind, event.currentTarget) : undefined
                          }
                        />
                      )
                    );
                  })}
                  {codes.includes('benchmark') && !basic && (
                    <ListRow
                      title="Xác nhận buổi hết sức"
                      onClick={(event) => openEditor('effort', event.currentTarget)}
                    />
                  )}
                </ListGroup>
              </section>
            ))}
            <Sheet
              title={editorTitle}
              desktop="drawer"
              open={Boolean(editor)}
              closeDisabled={busy}
              finalFocus={() => editorTrigger.current ?? true}
              onOpenChange={(open) => {
                if (!open && !busy) setEditor(undefined);
              }}
              footer={
                <Button type="submit" form={editorId} fullWidth disabled={busy}>
                  {editor === 'effort' ? 'Xác nhận buổi hết sức' : 'Lưu xác nhận'}
                </Button>
              }
            >
              {editor && (
                <ProfileForm
                  key={editor}
                  formId={editorId}
                  insideSheet
                  kind={editor}
                  initialValues={data.saved}
                  proposedRace={raceNeedsSave ? proposedRace : undefined}
                  busy={busy}
                  save={saveEditor}
                />
              )}
            </Sheet>
            <StickyActionBar className="z-[1] -mx-4 mt-auto">
              <Button
                fullWidth
                className="min-h-[52px] disabled:bg-subtle disabled:text-ink-2 disabled:opacity-100"
                disabled={busy || (blocked && blockers.length === 0)}
                aria-describedby={blockerId}
                onClick={(event) => (blocked ? goToBlocker(event.currentTarget) : onContinue(race))}
              >
                {blocked
                  ? blockers.length === 1
                    ? `Bổ sung: ${blockers[0]}`
                    : `Bổ sung ${formatNumberVi(blockers.length)} mục còn thiếu`
                  : actions[data.decision]}
              </Button>
            </StickyActionBar>
          </>
        )}
      </main>
    </div>
  );
}
