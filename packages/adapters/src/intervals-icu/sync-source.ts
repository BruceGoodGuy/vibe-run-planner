import {
  err,
  IntervalsActivitiesSchema,
  IntervalsWellnessSchema,
  LocalDateSchema,
  ok,
  SyncedHealthDaySchema,
  type Result,
  type SourceActivity,
  type SyncedHealthDay,
} from '@run-planner/contracts';

// Vận động viên `0` là chủ của API key.
const ATHLETE_URL = 'https://intervals.icu/api/v1/athlete/0';
/** Đọc chồng 2 ngày trước mốc cũ để lấy activity hoặc số đo đồng bộ muộn từ Garmin. */
const OVERLAP_DAYS = 2;
/** Lần đầu lấy 28 ngày sức khoẻ, đủ cho trung bình 28 ngày (spec §5). */
const INITIAL_HEALTH_DAYS = 28;

type SourceError = 'unauthorized' | 'rate_limited' | 'network' | 'invalid_response';

interface Window {
  readonly lastSyncedAt: string | null;
  readonly through: string;
}

function day(iso: string, shiftDays = 0): string {
  const date = new Date(iso);
  date.setUTCDate(date.getUTCDate() + shiftDays);
  return date.toISOString().slice(0, 10);
}

/**
 * Đọc activity và wellness của chủ API key trên intervals.icu (T62). Một trang mỗi lần gọi
 * (`nextCursor` luôn null). Chưa lưu FIT gốc vì app chưa có kho file: `hasOriginalFit` là false.
 */
export function intervalsSyncSource(input: { apiKey: string; fetcher?: typeof fetch }) {
  const fetcher = input.fetcher ?? fetch;

  async function get(path: string): Promise<Result<unknown, SourceError>> {
    try {
      const response = await fetcher(ATHLETE_URL + path, {
        // Không theo chuyển hướng để không gửi key sang nơi khác.
        redirect: 'manual',
        signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Basic ${btoa(`API_KEY:${input.apiKey}`)}` },
      });
      const { status } = response;
      if (response.ok) return ok(await response.json());
      if (status === 401 || status === 403) return err('unauthorized');
      if (status === 429) return err('rate_limited');
      return err(status >= 400 && status < 500 ? 'invalid_response' : 'network');
    } catch (error) {
      return err(error instanceof SyntaxError ? 'invalid_response' : 'network');
    }
  }

  return {
    async listActivities(
      window: Window & { readonly from: string },
    ): Promise<Result<{ items: SourceActivity[]; nextCursor: null }, SourceError>> {
      const oldest = day(window.from, -OVERLAP_DAYS);
      const newest = day(window.through);
      const response = await get(`/activities?oldest=${oldest}&newest=${newest}`);
      if (!response.ok) return response;
      const parsed = IntervalsActivitiesSchema.safeParse(response.value);
      if (!parsed.success) return err('invalid_response');
      const items: SourceActivity[] = [];
      for (const row of parsed.data) {
        const startAt = new Date(row.start_date);
        const localDate = LocalDateSchema.safeParse(row.start_date_local.slice(0, 10));
        if (Number.isNaN(startAt.getTime()) || !localDate.success) continue;
        items.push({
          sourceActivityId: row.id,
          startAt: startAt.toISOString(),
          localDate: localDate.data,
          sport: (row.type ?? 'other').toLowerCase(),
          name: row.name ?? null,
          durationS: row.moving_time ?? row.elapsed_time ?? 0,
          distanceM: row.distance ?? 0,
          elevationGainM: row.total_elevation_gain ?? null,
          avgHr: row.average_heartrate ? Math.round(row.average_heartrate) : null,
          maxHr: row.max_heartrate ? Math.round(row.max_heartrate) : null,
          hasOriginalFit: false,
        });
      }
      return ok({ items, nextCursor: null });
    },

    downloadFit(): Promise<Result<never, SourceError>> {
      return Promise.resolve(err('invalid_response'));
    },

    async listHealth(
      window: Window,
    ): Promise<Result<{ items: SyncedHealthDay[]; nextCursor: null }, SourceError>> {
      const oldest = window.lastSyncedAt
        ? day(window.lastSyncedAt, -OVERLAP_DAYS)
        : day(window.through, -INITIAL_HEALTH_DAYS);
      const newest = day(window.through);
      const response = await get(`/wellness?oldest=${oldest}&newest=${newest}`);
      if (!response.ok) return response;
      const parsed = IntervalsWellnessSchema.safeParse(response.value);
      if (!parsed.success) return err('invalid_response');
      const items: SyncedHealthDay[] = [];
      for (const row of parsed.data) {
        // Từng dòng phải hợp lệ; dòng lệch (ví dụ tim nghỉ ngoài khoảng) thì bỏ, không hỏng cả lượt.
        const day = SyncedHealthDaySchema.safeParse({
          localDate: row.id,
          restingHr: row.restingHR ? Math.round(row.restingHR) : null,
          hrvMs: row.hrv ?? null,
          sleepDurationS: row.sleepSecs ?? null,
          sleepScore: typeof row.sleepScore === 'number' ? Math.round(row.sleepScore) : null,
          // VO2 max ngoài khoảng hợp lý thì bỏ riêng trường này, không bỏ cả ngày (T64).
          vo2max: row.vo2max && row.vo2max >= 10 && row.vo2max <= 100 ? row.vo2max : null,
        });
        if (!day.success) continue;
        const { restingHr, hrvMs, sleepDurationS, sleepScore, vo2max } = day.data;
        if ([restingHr, hrvMs, sleepDurationS, sleepScore, vo2max].every((v) => v === null))
          continue;
        items.push(day.data);
      }
      return ok({ items, nextCursor: null });
    },
  };
}
