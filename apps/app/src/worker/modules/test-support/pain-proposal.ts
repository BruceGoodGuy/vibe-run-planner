import {
  CheckinRequestSchema,
  ProfilePatchSchema,
  type LocalDate,
  type NewActivity,
} from '@run-planner/contracts';
import type { UserRepos } from '@run-planner/db';
import { addDays } from '@run-planner/domain';
import { seedPlanTraining } from './plan-training';

/** Chỉ phần service cần dùng; composition root truyền bản thật. */
export interface PainProposalServices {
  readonly profile: { patch(form: unknown, attemptId: string): Promise<{ ok: boolean }> };
  readonly plans: {
    preview(
      request: { kind: 'normal'; name: string },
      attemptId: string,
    ): Promise<{ ok: true; value: { request: object; revision: string } } | { ok: false }>;
    save(
      request: never,
      attemptId: string,
    ): Promise<{ ok: true; value: { id: string; revision: string } } | { ok: false }>;
    activate(id: string, revision: string, expected: null): Promise<{ ok: boolean }>;
  };
  readonly checkin: { save(activityId: string, body: never): Promise<{ ok: boolean }> };
}

function run(date: LocalDate, hour: string, id: string): NewActivity {
  return {
    source: 'garmin',
    sourceActivityId: id,
    startAt: `${date}T${hour}:00:00.000Z`,
    localDate: date,
    sport: 'running',
    name: null,
    durationS: 2400,
    distanceM: 6000,
    elevationGainM: 5,
    avgHr: null,
    maxHr: null,
    fitObjectKey: null,
    shoeId: null,
    metrics: null,
    metricsVersion: null,
    laps: [],
  };
}

/**
 * Plan 10 km đang chạy, tạo qua đúng các service mà route thật dùng (T28, T65). Trả id plan.
 */
export async function seedActivePlan(
  repo: UserRepos,
  services: Pick<PainProposalServices, 'profile' | 'plans'>,
  today: LocalDate,
  now: string,
): Promise<string> {
  await seedPlanTraining(repo, today, now);
  const attemptId = crypto.randomUUID();
  const form = ProfilePatchSchema.parse({
    race: { distanceM: 10000, date: addDays(today, 66), startTime: '05:30', elevationGainM: 30 },
    availability: {
      days: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, maxMinutes: 100 })),
      longRunWeekday: 7,
    },
    gym: { legWeekdays: [], upperWeekdays: [] },
    pain: { locations: {} },
    injuries: { entries: [] },
    parQ: { version: '2023', answers: Array<boolean>(7).fill(false) },
  });
  const fail = (step: string) => new Error(`seed_pain_proposal_${step}`);
  if (!(await services.profile.patch(form, attemptId)).ok) throw fail('profile');
  const preview = await services.plans.preview({ kind: 'normal', name: 'Plan 10 km' }, attemptId);
  if (!preview.ok) throw fail('preview');
  const saved = await services.plans.save(
    {
      ...preview.value.request,
      saveId: crypto.randomUUID(),
      revision: preview.value.revision,
    } as never,
    attemptId,
  );
  if (!saved.ok) throw fail('save');
  if (!(await services.plans.activate(saved.value.id, saved.value.revision, null)).ok)
    throw fail('activate');
  return saved.value.id;
}

/**
 * Plan đang chạy và một đề xuất "đau 2 buổi" chờ duyệt (T28, e2e). Đi qua đúng các service mà
 * route thật dùng, nên đề xuất có diff và kết quả kiểm tra plan thật.
 */
export async function seedPainProposal(
  repo: UserRepos,
  services: PainProposalServices,
  today: LocalDate,
  now: string,
) {
  await seedActivePlan(repo, services, today, now);
  const fail = (step: string) => new Error(`seed_pain_proposal_${step}`);

  const yesterday = addDays(today, -1);
  for (const [hour, id] of [
    ['00', 'e2e-pain-1'],
    ['10', 'e2e-pain-2'],
  ] as const) {
    const created = await repo.activities.upsert(run(yesterday, hour, id));
    if (!created.ok) throw fail('activity');
    const body = CheckinRequestSchema.parse({
      clientId: crypto.randomUUID(),
      rpe: 6,
      pain: ['knee'],
      shoeId: null,
      note: '',
    });
    if (!(await services.checkin.save(created.value.id, body as never)).ok) throw fail('checkin');
  }
}
