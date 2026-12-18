import type {
  IsoTimestamp,
  LocalDate,
  PlanReadinessResult,
  ProfileFacts,
  ProfileOptionalItem,
  ProfileRequiredItem,
  ProfileTemperatureItem,
} from '@run-planner/contracts';
import { BENCHMARK_RULES, checkBenchmarkValidity } from '../benchmark/validity';
import { addDays, daysBetween } from '../local-date';
import { vdotFromPerformance } from '../vdot/vdot';

export interface ReadinessClock {
  /** Timestamp ISO UTC. `today` là ngày lịch của Penn. */
  readonly now: IsoTimestamp;
  readonly today: LocalDate;
}

type Evidence = Pick<ProfileRequiredItem, 'status' | 'source' | 'observedAt' | 'expiresAt'>;
type Source = NonNullable<Evidence['source']>;
const missing: Evidence = { status: 'missing', source: null, observedAt: null, expiresAt: null };

// Hạn spec §1.1. LTHR cùng hạn HRmax (T11, câu trả lời 2).
const HOUR_MS = 3_600_000;
const HISTORY_HOURS = 48;
const RESTING_HR_DAYS = 7;
const FORECAST_DAYS = 10;
const FORECAST_HOURS = 24;
/** Lịch sử tự khai dùng được 28 ngày (quy tắc app, T59): sau đó hỏi lại. */
const SELF_HISTORY_DAYS = 28;
/** Mục V01 được miễn ở chế độ Cơ bản (T59, spec §1.3). */
export const BASIC_MODE_WAIVED = ['heart_rate', 'resting_hr', 'gym'] as const;

export type PlanMode = 'basic' | 'advanced';
export type PaceBasis = 'benchmark' | 'self_reported_result';

/** Hạn 12 tháng theo lịch, ghim 29/2 vào ngày cuối tháng 2 của năm sau. */
function afterYear(date: LocalDate): LocalDate {
  const next = new Date(`${date}T00:00:00Z`);
  const month = next.getUTCMonth();
  next.setUTCFullYear(next.getUTCFullYear() + 1);
  if (next.getUTCMonth() !== month) next.setUTCDate(0);
  return next.toISOString().slice(0, 10) as LocalDate;
}

function dated(
  today: LocalDate,
  source: Source,
  observedAt?: LocalDate,
  expiresAt?: LocalDate,
): Evidence {
  if (!observedAt) return missing;
  const status = observedAt > today ? 'missing' : expiresAt && today > expiresAt ? 'expired' : 'ok';
  return { status, source, observedAt, expiresAt: expiresAt ?? null };
}

function timed(now: string, source: Source, observedAt: string, hours?: number): Evidence {
  const observedMs = Date.parse(observedAt);
  const nowMs = Date.parse(now);
  if (!Number.isFinite(nowMs)) throw new RangeError('evaluatePlanReadiness: now không hợp lệ');
  if (!Number.isFinite(observedMs))
    throw new RangeError('evaluatePlanReadiness: observedAt không hợp lệ');
  const expiry = hours === undefined ? null : observedMs + hours * HOUR_MS;
  const status =
    nowMs < observedMs ? 'missing' : expiry !== null && nowMs > expiry ? 'expired' : 'ok';
  return {
    status,
    source,
    observedAt,
    expiresAt: expiry === null ? null : new Date(expiry).toISOString(),
  };
}

function forAttempt(
  fact: ProfileFacts['pain'] | ProfileFacts['injuries'],
  attemptId: string,
  today: LocalDate,
): Evidence {
  const evidence = dated(today, 'penn', fact?.confirmedOn);
  // Spec §1.1: hỏi lại cả đau và chấn thương mỗi lần lập plan.
  return fact && evidence.status === 'ok' && fact.attemptId !== attemptId
    ? { ...evidence, status: 'expired' }
    : evidence;
}

function confirmedActivities(facts: Pick<ProfileFacts, 'effortConfirmations'>, today: LocalDate) {
  const confirmed = new Map<string, LocalDate>();
  for (const { activityId, confirmedOn } of facts.effortConfirmations ?? []) {
    const previous = confirmed.get(activityId);
    if (confirmedOn <= today && (!previous || confirmedOn > previous)) {
      confirmed.set(activityId, confirmedOn);
    }
  }
  return confirmed;
}

export function selectHrReference(
  facts: Pick<ProfileFacts, 'lthr' | 'hrMaxMeasurements' | 'effortConfirmations'>,
  today: LocalDate,
  confirmations = confirmedActivities(facts, today),
) {
  const { lthr } = facts;
  const threshold = lthr
    ? dated(today, 'garmin', lthr.measuredOn, afterYear(lthr.measuredOn))
    : missing;
  let maxBpm: number | undefined;
  let maxEvidence = missing;
  let expiredMax = missing;
  for (const { activityId, measuredOn, bpm, rpe } of facts.hrMaxMeasurements ?? []) {
    const confirmedOn = confirmations.get(activityId);
    const checkin = rpe !== undefined && rpe >= BENCHMARK_RULES.minRpe;
    // Spec §1.1, §2.2: khi tìm HRmax không lấy chính peak đang xét làm bằng chứng hết sức.
    if (!checkin && (rpe !== undefined || !confirmedOn || confirmedOn < measuredOn)) continue;
    const evidence = dated(
      today,
      checkin ? 'garmin_checkin' : 'penn_confirmed',
      measuredOn,
      afterYear(measuredOn),
    );
    if (
      evidence.status === 'expired' &&
      (!expiredMax.observedAt || measuredOn > expiredMax.observedAt)
    ) {
      expiredMax = evidence;
    }
    if (
      evidence.status === 'ok' &&
      (maxBpm === undefined ||
        bpm > maxBpm ||
        (bpm === maxBpm && measuredOn > (maxEvidence.observedAt ?? '')))
    ) {
      maxBpm = bpm;
      maxEvidence = evidence;
    }
  }
  // Spec §2.1: vùng HR ưu tiên LTHR. Giữ HRmax còn hạn để kiểm bằng chứng §2.2 của mốc.
  const heartRate: PlanReadinessResult['heartRate'] = {
    ...(maxBpm === undefined ? {} : { measuredHrMax: maxBpm }),
    ...(lthr && threshold.status === 'ok' ? { lthr: lthr.bpm } : {}),
  };
  const evidence =
    [threshold, maxEvidence].find(({ status }) => status === 'ok') ??
    [threshold, expiredMax].find(({ status }) => status === 'expired') ??
    (lthr ? threshold : missing);
  return { evidence, heartRate };
}

function currentBenchmark(
  fact: ProfileFacts['benchmark'],
  today: LocalDate,
  confirmations: ReadonlyMap<string, LocalDate>,
  measuredHrMax: number | undefined,
): { evidence: Evidence; benchmark: PlanReadinessResult['benchmark'] } {
  if (!fact) return { evidence: missing, benchmark: null };
  const confirmedOn = confirmations.get(fact.activityId);
  const confirmed =
    confirmedOn !== undefined &&
    confirmedOn >= fact.candidate.date &&
    fact.candidate.rpe === undefined &&
    (fact.candidate.secondHalfAvgHr === undefined || measuredHrMax === undefined);
  const benchmark = {
    ...fact.candidate,
    measuredHrMax,
    ...(confirmed ? { effortConfirmedByPenn: true as const } : {}),
  };
  if (measuredHrMax === undefined) delete benchmark.measuredHrMax;
  const validity = checkBenchmarkValidity(benchmark, today);
  // Spec §1.1, §2.1–2.2: mốc còn hạn phải hợp lệ và có thể dùng tra vùng pace.
  const usableExceptAge = validity.flags.every(
    ({ severity, code }) => severity === 'warn' || code === 'STALE',
  );
  const evidence = dated(
    today,
    confirmed ? 'penn_confirmed' : 'garmin_checkin',
    benchmark.date,
    addDays(benchmark.date, BENCHMARK_RULES.maxAgeDays),
  );
  if (!usableExceptAge || !vdotFromPerformance(benchmark).ok) {
    return { evidence: { ...evidence, status: 'missing' }, benchmark: null };
  }
  return { evidence, benchmark: validity.usable ? benchmark : null };
}

function temperature(facts: ProfileFacts, clock: ReadinessClock): Evidence {
  const { race, raceTemperature: value } = facts;
  if (!race || !value || value.raceDate !== race.date || value.startTime !== race.startTime)
    return missing;
  const days = daysBetween(clock.today, race.date);
  // Spec §1.1: quá 10 ngày dùng khí hậu tháng, trong 10 ngày cuối dùng dự báo cập nhật hằng ngày.
  if (
    days <= 0 ||
    value.source !== (days > FORECAST_DAYS ? 'climate_average' : 'weather_forecast')
  ) {
    return missing;
  }
  return timed(
    clock.now,
    value.source,
    value.observedAt,
    days <= FORECAST_DAYS ? FORECAST_HOURS : undefined,
  );
}

/** Spec §1.1, §1.3 và T11, câu trả lời 1. Dùng chung cho cổng hồ sơ và V01. */
export function waivedReadinessItem(
  code: string,
  branch: 'full' | 'benchmark_pending' | 'easy_only',
  parQPositive: boolean,
  mode: PlanMode = 'advanced',
): boolean {
  return (
    (code === 'benchmark' && branch !== 'full') ||
    (code === 'heart_rate' && branch === 'easy_only' && parQPositive) ||
    (mode === 'basic' && (BASIC_MODE_WAIVED as readonly string[]).includes(code))
  );
}

/**
 * Lịch sử tập tự khai của chế độ Cơ bản (T59): một con số hiện tại được dùng cho cả 12 tuần.
 * Hết hạn sau 28 ngày. Trả `null` khi không có.
 */
export function selfHistoryInputs(
  fact: ProfileFacts['selfHistory'],
  today: LocalDate,
): {
  weeklyKm: number[];
  weeklyRunCount: number[];
  longestRunKm: number;
  evidence: Evidence;
} | null {
  if (!fact) return null;
  return {
    weeklyKm: Array<number>(12).fill(fact.weeklyKm),
    weeklyRunCount: Array<number>(12).fill(fact.weeklyRunCount),
    longestRunKm: fact.longestRunKm,
    evidence: dated(today, 'penn', fact.confirmedOn, addDays(fact.confirmedOn, SELF_HISTORY_DAYS)),
  };
}

/**
 * Mốc tính pace từ thành tích tự khai (T59, spec §1.3). Không có bằng chứng từ đồng hồ, nên chỉ nhận
 * khi người dùng xác nhận đã chạy hết sức trên đường gần như phẳng; khi đó coi như RPE 9, GPS ổn
 * định và leo dốc 0 m. Plan vẫn xếp buổi test xác nhận ở tuần 2.
 */
function selfBenchmark(
  fact: ProfileFacts['selfResult'],
  today: LocalDate,
): { evidence: Evidence; benchmark: PlanReadinessResult['benchmark'] } | null {
  if (!fact) return null;
  const evidence = dated(today, 'penn', fact.date, addDays(fact.date, BENCHMARK_RULES.maxAgeDays));
  const benchmark = {
    date: fact.date,
    distanceM: fact.distanceM,
    timeS: fact.timeS,
    rpe: 9,
    gpsStable: true,
    elevationGainM: 0,
  };
  if (evidence.status !== 'ok' || !fact.allOut || !fact.flat || !vdotFromPerformance(benchmark).ok)
    return {
      evidence: { ...evidence, status: evidence.status === 'ok' ? 'missing' : evidence.status },
      benchmark: null,
    };
  return { evidence, benchmark };
}

/** Đánh giá trên facts đã qua Zod và đồng hồ tường minh; không thay đổi đầu vào. */
export function evaluatePlanReadiness(
  facts: ProfileFacts,
  clock: ReadinessClock,
): PlanReadinessResult {
  const { now, today } = clock;
  const { race, restingHr, availability, gym, pain, injuries, parQ } = facts;
  const mode: PlanMode = facts.planMode?.mode ?? 'advanced';
  const confirmations = confirmedActivities(facts, today);
  const hr = selectHrReference(facts, today, confirmations);
  const measured = currentBenchmark(
    facts.benchmark,
    today,
    confirmations,
    hr.heartRate.measuredHrMax,
  );
  // Chế độ Cơ bản (T59): mốc có bằng chứng vẫn được ưu tiên; thiếu thì dùng số tự khai.
  const self =
    mode === 'basic' && !measured.benchmark ? selfBenchmark(facts.selfResult, today) : null;
  const benchmark = self?.benchmark ? self : measured;
  const paceBasis: PaceBasis = self?.benchmark ? 'self_reported_result' : 'benchmark';
  const garminHistoryEvidence = facts.history
    ? timed(now, 'garmin', facts.history.syncedAt, HISTORY_HOURS)
    : missing;
  const selfHistory = mode === 'basic' ? selfHistoryInputs(facts.selfHistory, today) : null;
  const useSelfHistory =
    selfHistory !== null && (garminHistoryEvidence.status !== 'ok' || !facts.history?.weeklyKm);
  const history = useSelfHistory ? { syncedAt: now, ...selfHistory } : facts.history;
  const historyEvidence = useSelfHistory
    ? selfHistory.evidence
    : history
      ? garminHistoryEvidence
      : missing;
  const raceEvidence = dated(today, 'penn', race?.confirmedOn);
  const injuryEvidence = forAttempt(injuries, facts.attemptId, today);
  const parQEvidence = parQ
    ? dated(today, 'penn', parQ.confirmedOn, afterYear(parQ.confirmedOn))
    : missing;
  const parQPositive = parQEvidence.status === 'ok' && parQ?.answers.some(Boolean) === true;

  const requiredItems: ProfileRequiredItem[] = [
    {
      code: 'race',
      ...raceEvidence,
      status: race && race.date <= today ? 'missing' : raceEvidence.status,
      supplement: 'enter_race',
    },
    {
      code: 'weekly_km',
      ...(history?.weeklyKm ? historyEvidence : missing),
      supplement: 'sync_garmin_history',
    },
    {
      code: 'weekly_run_count',
      ...(history?.weeklyRunCount ? historyEvidence : missing),
      supplement: 'sync_garmin_history',
    },
    {
      code: 'longest_run',
      ...(history?.longestRunKm !== undefined ? historyEvidence : missing),
      supplement: 'sync_garmin_history',
    },
    { code: 'benchmark', ...benchmark.evidence, supplement: 'record_benchmark' },
    { code: 'heart_rate', ...hr.evidence, supplement: 'measure_hr_reference' },
    {
      code: 'resting_hr',
      ...(restingHr
        ? dated(
            today,
            'garmin',
            restingHr.measuredOn,
            addDays(restingHr.measuredOn, RESTING_HR_DAYS),
          )
        : missing),
      supplement: 'sync_resting_hr',
    },
    {
      code: 'availability',
      ...dated(today, 'penn', availability?.confirmedOn),
      supplement: 'enter_availability',
    },
    {
      code: 'gym',
      ...(gym ? dated(today, gym.source, gym.confirmedOn) : missing),
      supplement: 'confirm_gym',
    },
    { code: 'pain', ...forAttempt(pain, facts.attemptId, today), supplement: 'confirm_pain' },
    {
      code: 'injury',
      ...injuryEvidence,
      status: injuries?.entries.some(({ date }) => date > injuries.confirmedOn)
        ? 'missing'
        : injuryEvidence.status,
      supplement: 'confirm_injuries',
    },
    { code: 'par_q', ...parQEvidence, supplement: 'complete_par_q' },
  ];

  // Spec §1.2: 14 đêm HRV để có mức nền. Các mục tuỳ chọn không có hạn riêng.
  const hrv = dated(today, 'garmin', facts.nightHrv?.measuredOn);
  const optionalItems: ProfileOptionalItem[] = [
    {
      code: 'night_hrv',
      ...hrv,
      status: (facts.nightHrv?.nights ?? 0) >= 14 ? hrv.status : 'missing',
      supplement: 'sync_night_hrv',
    },
    { code: 'sleep', ...dated(today, 'garmin', facts.sleep?.measuredOn), supplement: 'sync_sleep' },
    {
      code: 'run_checkin',
      ...dated(today, 'penn', facts.runCheckin?.measuredOn),
      supplement: 'add_run_checkin',
    },
    {
      code: 'shoe_distance',
      ...dated(today, 'penn', facts.shoeDistance?.measuredOn),
      supplement: 'enter_shoe_distance',
    },
    {
      code: 'personal_best',
      ...dated(today, 'penn', facts.personalBest?.measuredOn),
      supplement: 'enter_personal_best',
    },
  ];

  const branch = parQPositive ? 'easy_only' : benchmark.benchmark ? 'full' : 'benchmark_pending';
  const blocked = requiredItems.some(
    ({ code, status }) => status !== 'ok' && !waivedReadinessItem(code, branch, parQPositive, mode),
  );
  const decision = blocked ? 'blocked' : branch === 'full' ? 'ready' : branch;
  const raceTemperature: ProfileTemperatureItem = {
    code: 'race_forecast',
    ...temperature(facts, clock),
    supplement: 'refresh_race_temperature',
  };
  const basis =
    hr.heartRate.lthr !== undefined
      ? 'lthr'
      : hr.heartRate.measuredHrMax !== undefined
        ? 'hrmax'
        : null;

  return {
    decision,
    planMode: mode,
    paceBasis: benchmark.benchmark ? paceBasis : 'benchmark',
    waived: mode === 'basic' ? [...BASIC_MODE_WAIVED] : [],
    requiredItems,
    optionalItems,
    raceTemperature,
    // Spec §1.1, §3.5 và T11, câu trả lời 5: thiếu/quá hạn dùng cùng giá trị null cho mục tiêu.
    raceTemperatureC:
      raceTemperature.status === 'ok' ? (facts.raceTemperature?.temperatureC ?? null) : null,
    benchmark: benchmark.benchmark,
    heartRate: hr.heartRate,
    advisory: parQPositive ? 'CONSULT_DOCTOR' : null,
    // Spec §1.1, §4.1: PAR-Q+ dương dùng HR đo được hoặc RPE 2–3/10.
    easyIntensity:
      decision !== 'easy_only'
        ? null
        : basis
          ? { method: 'heart_rate', basis }
          : { method: 'rpe', min: 2, max: 3 },
  };
}
