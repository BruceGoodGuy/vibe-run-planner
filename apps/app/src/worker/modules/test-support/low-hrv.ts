import type { LocalDate, WorkoutEdit } from '@run-planner/contracts';
import type { UserRepos } from '@run-planner/db';
import { addDays } from '@run-planner/domain';
import { seedActivePlan, type PainProposalServices } from './pain-proposal';

type Outcome<T> = { ok: true; value: T } | { ok: false };

/** Phần service plan mà seed cần thêm; composition root truyền bản thật. */
export interface LowHrvServices extends Pick<PainProposalServices, 'profile' | 'plans'> {
  readonly planEdits: {
    get(id: string): Promise<
      Outcome<{
        revision: string;
        plan: { weeks: { workouts: { date: string; hard: boolean; purpose: string }[] }[] };
        workouts: { id: string; date: string }[];
      }>
    >;
    workoutEditor(id: string, workoutId: string): Promise<Outcome<{ form: WorkoutEdit }>>;
    saveWorkout(
      id: string,
      workoutId: string,
      revision: string,
      edit: WorkoutEdit,
    ): Promise<Outcome<{ revision: string }>>;
  };
}

/**
 * Plan đang chạy, 60 đêm HRV nền quanh 60 ms rồi 7 đêm gần nhất 40 ms (mức sẵn sàng Thấp, T65,
 * e2e), và một bài nặng hôm nay hoặc ngày mai. Lịch sinh ra tuỳ thứ trong tuần, nên nếu hai ngày
 * đó chưa có bài nặng thì đổi nội dung bài của một trong hai ngày thành bài nặng đầu tiên của plan,
 * qua đúng service sửa bài.
 */
export async function seedLowHrv(
  repo: UserRepos,
  services: LowHrvServices,
  today: LocalDate,
  now: string,
) {
  const fail = (step: string) => new Error(`seed_low_hrv_${step}`);
  const planId = await seedActivePlan(repo, services, today, now);
  for (let offset = -60; offset <= 0; offset++)
    await repo.healthDaily.upsert({
      localDate: addDays(today, offset),
      restingHr: 50,
      hrvMs: offset >= -6 ? 40 : offset % 2 === 0 ? 55 : 65,
      sleepDurationS: 8 * 3600,
      sleepScore: null,
      source: 'garmin',
    });

  const detail = await services.planEdits.get(planId);
  if (!detail.ok) throw fail('get');
  const all = detail.value.plan.weeks.flatMap(({ workouts }) => workouts);
  const soon = [today, addDays(today, 1)];
  const isHard = (w: { hard: boolean; purpose: string }) =>
    w.hard && w.purpose !== 'benchmark_test';
  if (all.some((w) => soon.includes(w.date as LocalDate) && isHard(w))) return;

  const idOf = (date: string) => detail.value.workouts.find((w) => w.date === date)?.id;
  const hard = all.find((w) => isHard(w) && !soon.includes(w.date as LocalDate));
  const hardId = hard && idOf(hard.date);
  if (!hardId) throw fail('no_hard');
  const source = await services.planEdits.workoutEditor(planId, hardId);
  if (!source.ok) throw fail('editor');
  for (const date of soon) {
    const target = all.find((w) => w.date === date && w.purpose !== 'benchmark_test');
    const targetId = target && idOf(date);
    if (!targetId) continue;
    const saved = await services.planEdits.saveWorkout(planId, targetId, detail.value.revision, {
      ...source.value.form,
      date,
    });
    if (saved.ok) return;
  }
  throw fail('no_slot');
}
