import {
  err,
  IntervalsEventsSchema,
  ok,
  type PlannedWorkout,
  type PushedWorkout,
  type Result,
  type WorkoutPushError,
} from '@run-planner/contracts';
import { workoutText } from './workout-text';

// Vận động viên `0` là chủ của API key.
const EVENTS_URL = 'https://intervals.icu/api/v1/athlete/0/events';

function shiftDate(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** Lịch intervals.icu của chủ API key. Chỉ ghi, xoá sự kiện mang `uid` của app. */
export function intervalsWorkoutSink(input: { apiKey: string; fetcher?: typeof fetch }) {
  const fetcher = input.fetcher ?? fetch;

  async function call(
    path: string,
    init?: { method: string; body: unknown },
  ): Promise<Result<unknown, WorkoutPushError>> {
    try {
      const response = await fetcher(EVENTS_URL + path, {
        method: init?.method ?? 'GET',
        // Không theo chuyển hướng để không gửi key sang nơi khác.
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
        headers: {
          Authorization: `Basic ${btoa(`API_KEY:${input.apiKey}`)}`,
          ...(init && { 'Content-Type': 'application/json' }),
        },
        body: init && JSON.stringify(init.body),
      });
      const { status } = response;
      if (response.ok) return ok(await response.json());
      if (status === 401 || status === 403) return err('unauthorized');
      if (status === 429) return err('rate_limited');
      return err(status >= 400 && status < 500 ? 'rejected' : 'network');
    } catch (error) {
      return err(error instanceof SyntaxError ? 'invalid_response' : 'network');
    }
  }

  return {
    /** Tạo hoặc sửa theo `uid`. Trả ID sự kiện theo `uid`. */
    async upsert(
      workouts: readonly PlannedWorkout[],
    ): Promise<Result<ReadonlyMap<string, string>, WorkoutPushError>> {
      const response = await call('/bulk?upsertOnUid=true', {
        method: 'POST',
        body: workouts.map(({ uid, date, title, steps }) => ({
          uid,
          category: 'WORKOUT',
          type: 'Run',
          start_date_local: `${date}T00:00:00`,
          name: title,
          description: workoutText(steps),
        })),
      });
      if (!response.ok) return response;
      const events = IntervalsEventsSchema.safeParse(response.value);
      if (!events.success) return err('invalid_response');
      const ids = new Map(events.data.map(({ id, uid }) => [uid, String(id)]));
      const found = new Map<string, string>();
      for (const { uid } of workouts) {
        const id = ids.get(uid);
        if (id === undefined) return err('invalid_response');
        found.set(uid, id);
      }
      return ok(found);
    },

    /** Xoá theo ID. Bài chưa có ID thì tìm theo `uid` trước. */
    async remove(workouts: readonly PushedWorkout[]): Promise<Result<void, WorkoutPushError>> {
      const ids = workouts.flatMap(({ eventId }) => (eventId === null ? [] : [Number(eventId)]));
      const unknown = workouts.filter(({ eventId }) => eventId === null);
      if (unknown.length) {
        const dates = unknown.map(({ date }) => date).sort();
        const query = new URLSearchParams({
          // Bài có thể đã dời trong tuần sau lần gửi mất phản hồi.
          oldest: shiftDate(dates[0]!, -6),
          newest: shiftDate(dates.at(-1)!, 6),
          category: 'WORKOUT',
        });
        const response = await call(`?${query.toString()}`);
        if (!response.ok) return response;
        const events = IntervalsEventsSchema.safeParse(response.value);
        if (!events.success) return err('invalid_response');
        const uids = new Set(unknown.map(({ uid }) => uid));
        for (const { id, uid } of events.data) if (uid && uids.has(uid)) ids.push(id);
      }
      if (!ids.length) return ok(undefined);
      // Sự kiện không còn tồn tại được intervals.icu bỏ qua.
      const response = await call('/bulk-delete', {
        method: 'PUT',
        body: ids.map((id) => ({ id })),
      });
      return response.ok ? ok(undefined) : response;
    },
  };
}
