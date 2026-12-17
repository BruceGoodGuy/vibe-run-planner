import {
  err,
  ok,
  PainProposalDiffV1Schema,
  type CheckinActivity,
  type CheckinEntry,
  type CheckinRequest,
  type CheckinSaved,
  type CheckinView,
  type LocalDate,
  type PainLocation,
  type PendingCheckins,
  type RepoError,
  type Result,
  type ShoeCreate,
  type ShoeWear,
  type WorkoutEdit,
} from '@run-planner/contracts';
import { addDays, detectPainStreak, shoeWear, type RunPain } from '@run-planner/domain';

export interface ShoeRow {
  readonly id: string;
  readonly name: string;
  readonly initialM: number;
  readonly runM: number;
  readonly replaceAtM: number | null;
}

export interface CheckinDeps {
  readonly checkins: {
    activity(id: string): Promise<Result<CheckinActivity, RepoError>>;
    latest(activityId: string): Promise<Result<CheckinEntry | null, RepoError>>;
    save(input: {
      clientId: string;
      activityId: string;
      rpe: number;
      pain: readonly PainLocation[];
      note: string;
      shoeId: string | null;
    }): Promise<Result<{ inserted: boolean }, RepoError>>;
    painNeighbours(activityId: string): Promise<Result<RunPain[], RepoError>>;
    pending(from: LocalDate): Promise<Result<CheckinActivity[], RepoError>>;
  };
  readonly shoes: {
    list(): Promise<ShoeRow[]>;
    get(id: string): Promise<Result<ShoeRow, RepoError>>;
    create(input: {
      name: string;
      initialDistanceM: number;
      replaceAtM: number | null;
    }): Promise<Result<string, RepoError>>;
  };
  readonly proposals: {
    createRuleIfNoPending(input: {
      planId: string;
      format: string;
      diff: string;
      validation: string;
      reason: string;
    }): Promise<Result<string | null, RepoError>>;
  };
  /** Tính lại chỉ số buổi chạy (tải buổi tập dùng RPE mới nhất). */
  refresh(activityId: string, asOf: string): Promise<Result<number | null, string>>;
  /** Bản xem trước đổi bài nặng sắp tới thành chạy nhẹ (module plans). */
  easyInsteadOfHard(): Promise<
    Result<
      {
        planId: string;
        revision: string;
        workoutId: string;
        edit: WorkoutEdit;
        check: unknown;
      } | null,
      { code: string }
    >
  >;
  readonly clock: { now(): string; today(): LocalDate };
  /** Chỉ ghi mã lỗi, không ghi dữ liệu sức khoẻ. */
  readonly warn: (event: string, fields?: Record<string, string>) => void;
}

export type CheckinError = RepoError | 'shoe_not_found';

/** Buổi chạy chờ check-in: 7 ngày lịch gần nhất (Penn duyệt T22). */
const PENDING_DAYS = 7;

const wear = (row: ShoeRow): ShoeWear => ({
  id: row.id,
  name: row.name,
  ...shoeWear({ initialM: row.initialM, runM: row.runM, replaceAtM: row.replaceAtM }),
});

export function createCheckinService(deps: CheckinDeps) {
  const { checkins, shoes, proposals, clock } = deps;

  async function proposeFor(locations: PainLocation[], activityIds: [string, string]) {
    const preview = await deps.easyInsteadOfHard();
    if (!preview.ok) {
      deps.warn('pain_proposal_preview_failed', { code: preview.error.code });
      return null;
    }
    if (!preview.value) return null;
    const { planId, revision, workoutId, edit, check } = preview.value;
    const diff = PainProposalDiffV1Schema.parse({
      format: 'runplanner.proposal.pain-skip-hard/v1',
      planId,
      planRevision: revision,
      workoutId,
      locations,
      activityIds,
      edit,
    });
    const created = await proposals.createRuleIfNoPending({
      planId,
      format: diff.format,
      diff: JSON.stringify(diff),
      validation: JSON.stringify(check),
      reason: 'pain_streak',
    });
    if (!created.ok) {
      deps.warn('pain_proposal_save_failed', { code: created.error });
      return null;
    }
    return created.value ? { id: created.value, date: edit.date } : null;
  }

  return {
    async view(activityId: string): Promise<Result<CheckinView, CheckinError>> {
      const activity = await checkins.activity(activityId);
      if (!activity.ok) return activity;
      const latest = await checkins.latest(activityId);
      if (!latest.ok) return latest;
      const list = await shoes.list();
      return ok({
        activity: activity.value,
        checkin: latest.value,
        fitRpe: null,
        shoes: list.map(wear),
      });
    },

    async save(
      activityId: string,
      request: CheckinRequest,
    ): Promise<Result<CheckinSaved, CheckinError>> {
      const activity = await checkins.activity(activityId);
      if (!activity.ok) return activity;
      if (request.shoeId !== null) {
        const shoe = await shoes.get(request.shoeId);
        if (!shoe.ok) return err(shoe.error === 'not_found' ? 'shoe_not_found' : shoe.error);
      }
      const saved = await checkins.save({ ...request, activityId });
      if (!saved.ok) return saved;

      // Check-in đã lưu; tính lại tải lỗi thì vẫn trả thành công nhưng báo chưa tính lại.
      const refreshed = await deps.refresh(activityId, clock.now());
      if (!refreshed.ok) deps.warn('checkin_load_refresh_failed', { code: refreshed.error });

      let shoe: ShoeWear | null = null;
      if (request.shoeId !== null) {
        const row = await shoes.get(request.shoeId);
        if (row.ok) shoe = wear(row.value);
      }

      let painStreak: PainLocation[] = [];
      let proposal: CheckinSaved['proposal'] = null;
      const neighbours = await checkins.painNeighbours(activityId);
      if (!neighbours.ok) deps.warn('pain_streak_failed', { code: neighbours.error });
      else {
        const streak = detectPainStreak(neighbours.value, activityId);
        if (streak) {
          painStreak = streak.locations;
          if (saved.value.inserted)
            proposal = await proposeFor(streak.locations, streak.activityIds);
        }
      }

      return ok({
        load: {
          recomputed: refreshed.ok,
          sessionRpe: refreshed.ok ? refreshed.value : null,
        },
        shoe,
        painStreak,
        proposal,
      });
    },

    async pending(): Promise<Result<PendingCheckins, CheckinError>> {
      const items = await checkins.pending(addDays(clock.today(), -(PENDING_DAYS - 1)));
      return items.ok ? ok({ items: items.value }) : items;
    },

    async createShoe(input: ShoeCreate): Promise<Result<ShoeWear, CheckinError>> {
      const id = await shoes.create({
        name: input.name,
        initialDistanceM: input.initialDistanceM,
        replaceAtM: input.replaceAtM ?? null,
      });
      if (!id.ok) return id;
      const row = await shoes.get(id.value);
      return row.ok ? ok(wear(row.value)) : row;
    },
  };
}

export type CheckinService = ReturnType<typeof createCheckinService>;
