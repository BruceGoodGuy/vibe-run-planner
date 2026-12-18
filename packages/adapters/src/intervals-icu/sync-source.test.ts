import { describe, expect, it } from 'vitest';
import { intervalsSyncSource } from './sync-source';

function fake(status: number, body: unknown) {
  const calls: { url: string; auth: string | null; redirect: RequestRedirect | undefined }[] = [];
  const fetcher = (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: input instanceof Request ? input.url : input.toString(),
      auth: new Headers(init?.headers).get('Authorization'),
      redirect: init?.redirect,
    });
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
  return { calls, source: intervalsSyncSource({ apiKey: 'k', fetcher: fetcher }) };
}

const window = {
  lastSyncedAt: '2026-12-16T00:00:00.000Z',
  through: '2026-12-18T00:00:00.000Z',
  from: '2026-12-16T00:00:00.000Z',
};

describe('intervalsSyncSource', () => {
  it('đổi activity sang dạng của app, đọc chồng 2 ngày, không theo chuyển hướng', async () => {
    const { calls, source } = fake(200, [
      {
        id: 'i101',
        start_date: '2026-12-17T00:30:00Z',
        start_date_local: '2026-12-17T07:30:00',
        type: 'Run',
        name: 'Chạy sáng',
        moving_time: 3000,
        elapsed_time: 3100,
        distance: 10000,
        total_elevation_gain: 40,
        average_heartrate: 148.6,
        max_heartrate: 171,
      },
      { id: 7, start_date: 'không phải ngày', start_date_local: '2026-12-17T07:30:00' },
    ]);
    const result = await source.listActivities(window);
    expect(result).toEqual({
      ok: true,
      value: {
        nextCursor: null,
        items: [
          {
            sourceActivityId: 'i101',
            startAt: '2026-12-17T00:30:00.000Z',
            localDate: '2026-12-17',
            sport: 'run',
            name: 'Chạy sáng',
            durationS: 3000,
            distanceM: 10000,
            elevationGainM: 40,
            avgHr: 149,
            maxHr: 171,
            hasOriginalFit: false,
          },
        ],
      },
    });
    expect(calls[0]?.url).toBe(
      'https://intervals.icu/api/v1/athlete/0/activities?oldest=2026-12-14&newest=2026-12-18',
    );
    expect(calls[0]?.auth).toBe(`Basic ${btoa('API_KEY:k')}`);
    expect(calls[0]?.redirect).toBe('manual');
  });

  it('wellness: lần đầu lấy 28 ngày, bỏ ngày không có số đo nào, VO2 max lệch chỉ bỏ trường đó', async () => {
    const { calls, source } = fake(200, [
      {
        id: '2026-12-17',
        restingHR: 51.4,
        hrv: 62.5,
        sleepSecs: 25_200,
        sleepScore: 81.2,
        vo2max: 52.3,
      },
      { id: '2026-12-16', restingHR: null, hrv: null },
      { id: '2026-12-15', restingHR: 50, vo2max: 120 },
    ]);
    const result = await source.listHealth({ ...window, lastSyncedAt: null });
    expect(result).toEqual({
      ok: true,
      value: {
        nextCursor: null,
        items: [
          {
            localDate: '2026-12-17',
            restingHr: 51,
            hrvMs: 62.5,
            sleepDurationS: 25_200,
            sleepScore: 81,
            vo2max: 52.3,
          },
          {
            localDate: '2026-12-15',
            restingHr: 50,
            hrvMs: null,
            sleepDurationS: null,
            sleepScore: null,
            vo2max: null,
          },
        ],
      },
    });
    expect(calls[0]?.url).toContain('/wellness?oldest=2026-11-20&newest=2026-12-18');
  });

  it('phân loại lỗi: 401 là unauthorized, 429 là rate_limited, phản hồi sai là invalid_response', async () => {
    expect(await fake(401, {}).source.listActivities(window)).toEqual({
      ok: false,
      error: 'unauthorized',
    });
    expect(await fake(429, {}).source.listHealth(window)).toEqual({
      ok: false,
      error: 'rate_limited',
    });
    expect(await fake(200, { not: 'array' }).source.listActivities(window)).toEqual({
      ok: false,
      error: 'invalid_response',
    });
    expect(await fake(503, {}).source.listHealth(window)).toEqual({
      ok: false,
      error: 'network',
    });
  });
});
