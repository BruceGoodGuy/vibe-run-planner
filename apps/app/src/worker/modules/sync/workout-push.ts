import {
  WORKOUT_PUSH_DAYS,
  type LocalDate,
  type PlannedWorkout,
  type WorkoutPushError,
  type WorkoutPushOverview,
} from '@run-planner/contracts';
import { addDays, compactSteps } from '@run-planner/domain';
import type { Logger } from '../../lib/log';
import type { WorkoutPushStore, WorkoutSink } from './ports';

/** Thương hiệu của app trên lịch intervals.icu và đồng hồ (Penn, 2026-12-18). */
export const CALENDAR_BRAND = 'from0';
const PLAN_NAME_MAX = 40;

/**
 * Tên bài trên lịch (T74): loại bài đứng đầu vì đồng hồ thường cắt tên dài, rồi tên plan và
 * thương hiệu. Tên bài trong app không đổi.
 */
export function calendarTitle(title: string, planName: string | null): string {
  // Ký tự điều khiển và xuống dòng thành dấu cách; cắt theo ký tự thật để không tách đôi emoji.
  const chars = Array.from(planName?.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').trim() ?? '');
  const short =
    chars.length > PLAN_NAME_MAX
      ? `${chars
          .slice(0, PLAN_NAME_MAX - 1)
          .join('')
          .trimEnd()}…`
      : chars.join('');
  return [title, short, CALENDAR_BRAND].filter(Boolean).join(' · ');
}

/** Lượt gửi giữ bài lâu hơn mức này coi như đã chết. Mỗi lệnh HTTP có trần 10 giây. */
const CLAIM_TTL_MS = 5 * 60_000;
/** Bài bị sửa đúng lúc đang gửi thì gửi lại ngay, tối đa từng này vòng. */
const MAX_ROUNDS = 3;

interface WorkoutPushDeps {
  readonly store: WorkoutPushStore;
  /** `null` khi chưa có API key, hoặc không chắc key thuộc về người dùng này. */
  readonly sink: WorkoutSink | null;
  readonly today: () => LocalDate;
  readonly nowMs: () => number;
  readonly log: Pick<Logger, 'info' | 'warn' | 'error'>;
}

export function createWorkoutPush({ store, sink, today, nowMs, log }: WorkoutPushDeps) {
  const staleBefore = () => new Date(nowMs() - CLAIM_TTL_MS).toISOString();

  /** Xoá bài của plan cũ. Lỗi ở đây không cản việc gửi plan mới. */
  async function removeOld(to: WorkoutSink): Promise<void> {
    const removals = await store.findRemovals({ from: today(), staleBefore: staleBefore() });
    if (!removals.length) return;
    const ids = removals.map(({ uid }) => uid);
    const removed = await to.remove(removals);
    if (removed.ok) {
      await store.markRemoved(ids);
      log.info('workout_push_removed', { count: ids.length });
      return;
    }
    log.warn('workout_push_remove_failed', { code: removed.error });
    if (removed.error === 'unauthorized') await store.blockRemovals(ids);
  }

  /** Gửi các bài tới hạn. Trả `true` khi có bài bị sửa trong lúc gửi. */
  async function sendDue(to: WorkoutSink): Promise<boolean> {
    const from = today();
    const claimed = await store.claimUpserts({
      from,
      to: addDays(from, WORKOUT_PUSH_DAYS - 1),
      staleBefore: staleBefore(),
    });
    const contents = new Map(claimed.map(({ content }) => [content.id, content]));
    const broken: string[] = [];
    const planned: PlannedWorkout[] = [];
    for (const { content, planName, segments } of claimed) {
      if (segments)
        planned.push({
          uid: content.id,
          date: content.localDate,
          title: calendarTitle(content.title, planName),
          steps: compactSteps(segments),
        });
      else broken.push(content.id);
    }
    await store.markFailed(broken, 'invalid_workout', true);

    async function send(batch: readonly PlannedWorkout[]) {
      const result = await to.upsert(batch);
      if (!result.ok) return { error: result.error, changed: false };
      log.info('workout_push_sent', { count: batch.length });
      const changed = await store.markSent(
        [...result.value].map(([uid, eventId]) => ({ content: contents.get(uid)!, eventId })),
      );
      return { error: null, changed };
    }
    async function fail(batch: readonly PlannedWorkout[], code: WorkoutPushError) {
      log.warn('workout_push_failed', { code, count: batch.length });
      await store.markFailed(
        batch.map(({ uid }) => uid),
        code,
        code === 'unauthorized',
      );
    }

    if (!planned.length) return false;
    const all = await send(planned);
    if (all.error !== 'rejected' || planned.length === 1) {
      if (all.error) await fail(planned, all.error);
      return all.changed;
    }
    // Một bài hỏng làm cả lô bị từ chối: gửi lẻ để các bài còn lại vẫn lên.
    let changed = false;
    for (const [index, workout] of planned.entries()) {
      const one = await send([workout]);
      changed ||= one.changed;
      if (one.error === 'rejected') await fail([workout], one.error);
      else if (one.error) {
        // Lỗi chung (key, mạng, giới hạn): các bài sau cũng sẽ lỗi nên dừng.
        await fail(planned.slice(index), one.error);
        break;
      }
    }
    return changed;
  }

  async function run(): Promise<void> {
    if (!sink) return;
    try {
      await removeOld(sink);
      for (let round = 0; round < MAX_ROUNDS && (await sendDue(sink)); round++);
    } catch (error) {
      // Bài còn ở `sending` sẽ được lượt sau nhận lại khi quá hạn giữ.
      log.error('workout_push_crashed', { name: error instanceof Error ? error.name : 'unknown' });
    }
  }

  const overview = async (): Promise<WorkoutPushOverview> => {
    const now = today();
    return { connected: sink !== null, today: now, items: await store.list(now) };
  };

  return {
    run,
    overview,
    async retry(): Promise<WorkoutPushOverview> {
      if (sink) {
        await store.retry();
        await run();
      }
      return overview();
    },
  };
}

export type WorkoutPush = ReturnType<typeof createWorkoutPush>;
