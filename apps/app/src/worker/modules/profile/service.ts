import {
  err,
  LocalDateSchema,
  ok,
  ProfileFactsSchema,
  type LocalDate,
  type PlanPreparationInput,
  type ProfileFacts,
  type ProfilePatch,
  type ProfilePlanData,
} from '@run-planner/contracts';
import {
  addDays,
  daysBetween,
  evaluatePlanReadiness,
  selfHistoryInputs,
} from '@run-planner/domain';
import type { ProfileClock, ProfileRepo } from './ports';

const localCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const HISTORY_WEEKS = 12;
const DAYS_PER_WEEK = 7;
const NO_ATTEMPT = 'no-active-attempt';

export function calendarNow(clock: ProfileClock) {
  const instant = new Date(clock.nowMs());
  return {
    now: instant.toISOString(),
    today: LocalDateSchema.parse(localCalendar.format(instant)),
  };
}

function trainingHistory(
  { historyRuns, syncedAt }: Awaited<ReturnType<ProfileRepo['readTraining']>>,
  historyFrom: LocalDate,
  today: LocalDate,
) {
  const weeklyMeters = Array<number>(HISTORY_WEEKS).fill(0);
  const weeklyRunCount = Array<number>(HISTORY_WEEKS).fill(0);
  const longRunFrom = addDays(today, -(4 * DAYS_PER_WEEK - 1));
  let longestRunM = 0;
  for (const { date, distanceM } of historyRuns) {
    const week = Math.floor(daysBetween(historyFrom, date) / DAYS_PER_WEEK);
    if (week >= 0 && week < HISTORY_WEEKS) {
      weeklyMeters[week] = weeklyMeters[week]! + distanceM;
      weeklyRunCount[week] = weeklyRunCount[week]! + 1;
    }
    if (date >= longRunFrom) longestRunM = Math.max(longestRunM, distanceM);
  }
  const schema = ProfileFactsSchema.shape.history.unwrap().shape;
  const parsedSync = schema.syncedAt.safeParse(syncedAt);
  if (!parsedSync.success) return undefined;
  const weeklyKm = schema.weeklyKm.safeParse(weeklyMeters.map((distanceM) => distanceM / 1000));
  const longestRunKm = schema.longestRunKm.safeParse(longestRunM / 1000);
  return {
    syncedAt: parsedSync.data,
    weeklyKm: weeklyKm.success ? weeklyKm.data : undefined,
    weeklyRunCount,
    longestRunKm: longestRunKm.success ? longestRunKm.data : undefined,
  };
}

export function createProfileService(repo: ProfileRepo, clock: ProfileClock) {
  async function inspect(
    attemptId: string | undefined,
    time = calendarNow(clock),
    plan: 'items' | 'guarded' = 'items',
  ) {
    const { today, now } = time;
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    const monday = addDays(today, -((weekday + 6) % DAYS_PER_WEEK));
    const historyFrom = addDays(monday, -HISTORY_WEEKS * DAYS_PER_WEEK);
    // 366 ngày phủ cả năm nhuận. Domain xét hạn đúng theo ngày kỷ niệm.
    const training = await repo.readTraining(addDays(today, -366), historyFrom, today, now, plan);
    const { items, sourceRevision } = training;
    if (!items) throw new Error('Profile sources missing from batch');
    const history = trainingHistory(training, historyFrom, today);
    const facts: ProfileFacts = {
      ...items,
      attemptId: attemptId ?? NO_ATTEMPT,
      history,
      effortConfirmations: training.effortConfirmations,
      hrMaxMeasurements: training.hrMaxMeasurements,
      restingHr: training.restingHr,
      sleep: training.sleep,
      nightHrv: training.nightHrv,
    };
    const readiness = evaluatePlanReadiness(facts, time);
    const { race, availability, parQ, selfHistory, selfResult } = facts;
    const basic = readiness.planMode === 'basic';
    // Chế độ Cơ bản (T59): lịch sử tự khai khi cổng đã chọn nguồn "penn"; chưa khai gym thì coi
    // như không tập gym.
    const self = basic ? selfHistoryInputs(selfHistory, today) : null;
    const usedHistory =
      self && readiness.requiredItems.find(({ code }) => code === 'weekly_km')?.source === 'penn'
        ? self
        : history;
    const gym =
      facts.gym ??
      (basic ? { legWeekdays: [] as number[], upperWeekdays: [] as number[] } : undefined);
    const saved: ProfilePlanData['saved'] = {
      race,
      availability,
      gym: facts.gym,
      parQ,
      selfHistory,
      selfResult,
    };
    let inputs: PlanPreparationInput | null = null;
    if (
      readiness.decision !== 'blocked' &&
      race &&
      availability &&
      gym &&
      usedHistory?.weeklyKm &&
      usedHistory.longestRunKm !== undefined
    ) {
      inputs = {
        race: {
          date: race.date,
          distanceM: race.distanceM,
          forecastTemperatureC: readiness.raceTemperatureC ?? undefined,
        },
        benchmark: readiness.decision === 'ready' ? readiness.benchmark : null,
        weeklyKm: usedHistory.weeklyKm,
        longestRunKm: usedHistory.longestRunKm,
        availability: availability.days,
        longRunWeekday: availability.longRunWeekday,
        legGymWeekdays: gym.legWeekdays,
        upperGymWeekdays: gym.upperWeekdays,
        heartRate: readiness.heartRate,
        parQPositive: readiness.decision === 'easy_only',
        ...(basic ? { planMode: 'basic' as const } : {}),
        ...(readiness.paceBasis !== 'benchmark' ? { paceBasis: readiness.paceBasis } : {}),
      };
    }
    // Các dữ liệu V01 có giá trị đầu vào riêng ngoài snapshot của engine.
    const verificationInputs = {
      race,
      pain: facts.pain,
      injuries: facts.injuries,
      parQ,
      restingHr: facts.restingHr,
      weeklyRunCount: usedHistory?.weeklyRunCount,
    };
    const weeklyKm = usedHistory?.weeklyKm;
    return { readiness, inputs, today, saved, verificationInputs, sourceRevision, weeklyKm };
  }

  return {
    inspect,
    async patch(form: ProfilePatch, attemptId: string | undefined) {
      const time = calendarNow(clock);
      const confirmedOn = time.today;
      const { race, availability, gym, pain, injuries, parQ, effortActivityId } = form;
      const { planMode, selfHistory, selfResult } = form;
      if (
        (!attemptId && (pain || injuries)) ||
        (race && race.date <= confirmedOn) ||
        (selfResult !== undefined &&
          (selfResult.date > confirmedOn || selfResult.date < oneYearBefore(confirmedOn))) ||
        injuries?.entries.some(({ date }) => date > confirmedOn)
      )
        return err('invalid_body' as const);
      const resolvedActivityId = effortActivityId
        ? await repo.resolveEffortActivityId(effortActivityId, time.now)
        : undefined;
      if (effortActivityId && !resolvedActivityId) {
        return err('activity_not_found' as const);
      }
      await repo.saveItems(
        {
          race: race && { ...race, confirmedOn },
          availability: availability && { ...availability, confirmedOn },
          gym: gym && { ...gym, confirmedOn, source: 'penn' },
          pain: pain && attemptId ? { ...pain, attemptId, confirmedOn } : undefined,
          injuries: injuries && attemptId ? { ...injuries, attemptId, confirmedOn } : undefined,
          parQ: parQ && { ...parQ, confirmedOn },
          planMode: planMode && { mode: planMode, confirmedOn },
          selfHistory: selfHistory && { ...selfHistory, confirmedOn },
          selfResult: selfResult && { ...selfResult, confirmedOn },
        },
        'user',
        resolvedActivityId ? { activityId: resolvedActivityId, confirmedOn } : undefined,
      );
      const { readiness, saved } = await inspect(attemptId, time);
      return ok({ ...readiness, saved });
    },
  };
}

export type ProfileService = ReturnType<typeof createProfileService>;

/** Kết quả tự khai cũ hơn 1 năm là dữ liệu rác: chặn ở API (domain chỉ dùng trong 42 ngày). */
function oneYearBefore(today: string) {
  return `${String(Number(today.slice(0, 4)) - 1)}${today.slice(4)}`;
}
