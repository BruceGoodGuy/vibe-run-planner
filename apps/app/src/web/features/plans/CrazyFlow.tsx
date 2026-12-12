import {
  ApiErrorSchema,
  CrazyPreviewResponseSchema,
  CrazyTooLongSchema,
  LocalDateSchema,
  PlanIfMatchSchema,
  PlanReadinessBlockedSchema,
  type CrazyPreviewRequest,
  type CrazyPreviewResponse,
  type CrazyTooLong,
  type GoalTier,
  type ProfilePatch,
} from '@run-planner/contracts';
import { Button, StickyHeader, formatNumberVi } from '@run-planner/ui';
import { useEffect, useRef, useState, type MouseEventHandler, type ReactNode } from 'react';
import { withPlanAttempt } from '../../lib/plan-attempt';
import { CrazyGoal } from './CrazyGoal';
import { CrazyPlanScreen } from './CrazyPlanScreen';
import { CrazySetup } from './CrazySetup';
import { CrazyTest } from './CrazyTest';
import {
  compactKm,
  crazyPaths as paths,
  raceDistances,
  shortDate,
  type CrazyPath,
  type RaceDistance,
} from './crazy-format';
import { formatPlanDate, formatPlanTime } from './format';

type PreviewState =
  | { preview: CrazyPreviewResponse; revision?: string }
  | { error: string; tooLong?: CrazyTooLong; needsProfile?: boolean; longRunUnavailable?: boolean };

const previewFailed = 'Chưa tính được bản xem trước. Hãy thử lại.';

async function loadPreview(
  input: CrazyPreviewRequest,
  signal: AbortSignal,
  attemptId: string,
): Promise<PreviewState> {
  try {
    const response = await fetch(withPlanAttempt('/api/plans/crazy/preview', attemptId), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal,
    });
    const data: unknown = await response.json();
    if (response.ok) {
      const parsed = CrazyPreviewResponseSchema.safeParse(data);
      return parsed.success
        ? {
            preview: parsed.data,
            revision: PlanIfMatchSchema.safeParse(response.headers.get('ETag')).data,
          }
        : { error: previewFailed };
    }
    const tooLong = CrazyTooLongSchema.safeParse(data);
    if (response.status === 409 && tooLong.success) {
      return {
        tooLong: tooLong.data,
        error: `Còn ${formatNumberVi(tooLong.data.daysToRace)} ngày tới race. Hãy lập plan thường cho cự ly này.`,
      };
    }
    if (response.status === 401) return { error: 'Phiên đã hết hạn. Hãy đăng nhập lại.' };
    if (response.status === 409)
      return {
        error: 'Chưa có dữ liệu để lập plan. Hãy bổ sung dữ liệu lập plan.',
        needsProfile: PlanReadinessBlockedSchema.safeParse(data).success,
      };
    if (response.status === 400) {
      const returned = ApiErrorSchema.safeParse(data);
      if (returned.data?.error.code === 'long_run_day_unavailable')
        return {
          error: 'Ngày chạy dài đã chọn không còn trong lịch rảnh.',
          longRunUnavailable: true,
        };
      return { error: 'Hãy chọn ngày race sau hôm nay và ngày chạy dài trong lịch rảnh.' };
    }
    if (response.status === 429) return { error: 'Bạn vừa gửi nhiều yêu cầu. Hãy thử lại sau.' };
  } catch {
    return { error: previewFailed };
  }
  return { error: previewFailed };
}

export function CrazyFlow({
  path,
  navigate,
  onBackClick,
  attemptId,
  savedRace,
  initialChoices,
  initialName,
  onCompleteProfile,
  children,
}: {
  path: CrazyPath;
  navigate: (path: string, replace?: boolean) => void;
  onBackClick: MouseEventHandler<HTMLAnchorElement>;
  attemptId: string;
  savedRace?: Pick<NonNullable<ProfilePatch['race']>, 'date' | 'distanceM'>;
  initialChoices?: Pick<CrazyPreviewRequest, 'benchmarkChoice' | 'longRunWeekday'> & {
    goalTier?: GoalTier;
  };
  initialName?: string;
  onCompleteProfile: (race: CrazyPreviewRequest['race']) => void;
  children?: ReactNode;
}) {
  const [distance, setDistance] = useState<RaceDistance>(
    () =>
      raceDistances.find(({ value }) => Number(value) === savedRace?.distanceM)?.value ?? '21097.5',
  );
  const [date, setDate] = useState(savedRace?.date ?? '');
  const [choice, setChoice] = useState(initialChoices?.benchmarkChoice);
  const [longRun, setLongRun] = useState(initialChoices?.longRunWeekday);
  const [tier, setTier] = useState<GoalTier>(initialChoices?.goalTier ?? 'target');
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; race: string; value: PreviewState }>();
  const heading = useRef<HTMLHeadingElement>(null);
  const race = `${date}:${distance}`;
  const key = `${race}:${choice ?? ''}:${longRun ?? ''}:${retry}`;
  const current = result?.key === key ? result.value : undefined;
  const preview = current && 'preview' in current ? current.preview : null;
  const revision = current && 'preview' in current ? current.revision : undefined;
  const validDate = LocalDateSchema.safeParse(date).data;
  const raceChanged =
    savedRace !== undefined &&
    (savedRace.date !== date || savedRace.distanceM !== Number(distance));
  const needsProfile =
    raceChanged || Boolean(current && 'error' in current && current.needsProfile);
  const pending = Boolean(validDate && !current && !needsProfile);
  const previous = result?.race === race && 'preview' in result.value ? result.value.preview : null;
  const page = preview ? path : paths.setup;

  useEffect(() => {
    if (!validDate || raceChanged) return;
    const request = new AbortController();
    const input = {
      race: { distanceM: Number(distance), date: validDate },
      benchmarkChoice: choice,
      longRunWeekday: longRun,
    };
    void loadPreview(input, request.signal, attemptId).then((value) => {
      if (!request.signal.aborted) setResult({ key, race, value });
    });
    return () => request.abort();
  }, [attemptId, choice, distance, key, longRun, race, raceChanged, validDate]);

  useEffect(() => {
    if (path !== page) navigate(page, true);
  }, [navigate, page, path]);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [page]);

  function changeDistance(value: RaceDistance) {
    setDistance(value);
    setChoice(undefined);
    setTier('target');
  }

  function changeDate(value: string) {
    setDate(value);
    setChoice(undefined);
    setTier('target');
  }

  const plan = preview?.plan;
  const distanceLabel = raceDistances.find(({ value }) => value === distance)?.label ?? '';
  const test = plan?.benchmark.status === 'test_scheduled' ? plan.benchmark.test : null;
  const reused = plan?.benchmark.status === 'reuse' ? preview?.setup.benchmark : null;
  const level = plan?.goal?.levels.find((item) => item.tier === tier);
  const raceInfo = plan && `${distanceLabel} ${formatPlanDate(plan.race.date)}`;
  const details = {
    [paths.setup]: {
      title: 'Crazy mode',
      subtitle: 'Khi race tới gần',
      backHref: '/plans',
      backLabel: 'Tất cả plan',
    },
    [paths.test]: {
      title: test
        ? `Test ${compactKm(test.distanceM)}K hết sức`
        : reused
          ? 'Dùng lại mốc'
          : 'Phương án test',
      subtitle: test ? `${shortDate(test.date)} · ${raceInfo}` : raceInfo,
      backHref: paths.setup,
      backLabel: 'Crazy mode',
    },
    [paths.goal]: {
      title: `Mục tiêu ${distanceLabel}`,
      subtitle: reused ? `${raceInfo} · mốc ${formatPlanTime(Math.round(reused.timeS))}` : raceInfo,
      backHref: paths.test,
      backLabel: test ? `Test ${compactKm(test.distanceM)}K` : 'Mốc thành tích',
    },
    [paths.plan]: {
      title: `Plan ${formatNumberVi(plan?.daysToRace ?? 0)} ngày`,
      subtitle: level
        ? `${raceInfo} · mục tiêu ${formatPlanTime(level.timeS)} · chờ duyệt`
        : test
          ? `${raceInfo} · chờ kết quả test`
          : raceInfo,
      backHref: paths.goal,
      backLabel: 'Mục tiêu',
    },
  }[page];

  return (
    <div className="crazy-flow mx-auto flex min-h-[100dvh] w-full max-w-[640px] flex-col">
      <StickyHeader
        backHref={details.backHref}
        backLabel={details.backLabel}
        onBackClick={onBackClick}
      />
      <main className="flex min-w-0 grow flex-col gap-4 px-5 pt-5 tabular-nums">
        <div>
          {details.subtitle && <p className="m-0 text-sm text-ink-2">{details.subtitle}</p>}
          <h1
            ref={heading}
            tabIndex={-1}
            className="m-0 mt-1 text-[30px] leading-tight font-bold tracking-tight uppercase focus:outline-none"
          >
            {details.title}
          </h1>
        </div>
        {children}
        {page === paths.setup && (
          <>
            <p className="m-0 text-sm leading-relaxed">
              Nhập cự ly và ngày race. App dùng lịch rảnh và thể lực hiện tại để xếp test khi phù
              hợp, tính mục tiêu và lập lịch tới ngày đua.
            </p>
            <CrazySetup
              distance={distance}
              date={date}
              preview={preview}
              profile={preview ?? (pending ? previous : null)}
              pending={pending}
              choice={choice}
              longRun={longRun}
              tooLong={current && 'error' in current ? (current.tooLong ?? null) : null}
              error={current && 'error' in current ? current.error : null}
              onDistance={changeDistance}
              onDate={changeDate}
              onChoice={setChoice}
              onLongRun={setLongRun}
              onContinue={() => navigate(paths.test)}
              onRetry={() => setRetry((value) => value + 1)}
            />
            {needsProfile && validDate && (
              <Button
                variant="secondary"
                className="mb-4"
                onClick={() => onCompleteProfile({ date: validDate, distanceM: Number(distance) })}
              >
                Bổ sung dữ liệu lập plan
              </Button>
            )}
            {current && 'error' in current && current.longRunUnavailable && (
              <Button variant="secondary" onClick={() => setLongRun(undefined)}>
                Dùng ngày chạy dài trong hồ sơ
              </Button>
            )}
          </>
        )}
        {page === paths.test && preview && (
          <CrazyTest preview={preview} onContinue={() => navigate(paths.goal)} />
        )}
        {page === paths.goal && preview && (
          <CrazyGoal
            plan={preview.plan}
            tier={tier}
            onTier={setTier}
            onContinue={() => navigate(paths.plan)}
          />
        )}
        {page === paths.plan && preview && (
          <CrazyPlanScreen
            key={revision}
            revision={revision}
            preview={preview}
            distance={distanceLabel}
            level={level}
            attemptId={attemptId}
            request={{
              kind: 'crazy',
              name:
                initialName ?? `Crazy ${distanceLabel} · ${formatPlanDate(preview.plan.race.date)}`,
              benchmarkChoice: choice,
              longRunWeekday: longRun,
              goalTier: level?.tier,
            }}
            onSaved={(id) => navigate(`/plans/${id}/check`)}
            onEdit={() => {
              setRetry((value) => value + 1);
              navigate(paths.setup);
            }}
          />
        )}
      </main>
    </div>
  );
}
