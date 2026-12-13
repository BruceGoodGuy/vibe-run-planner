import { describe, expect, it, vi } from 'vitest';
import { intervalsWorkoutSink } from './workout-sink';

const apiKey = 'khoa-thu-khong-phai-that';
const workout = {
  uid: 'fc4f3ee3-aa36-40a0-8706-2a5bd743cf17',
  date: '2026-12-18',
  title: 'Chạy nhẹ',
  steps: [
    {
      zone: 'E' as const,
      distanceM: 5000,
      durationS: 1700,
      target: { method: 'pace' as const, pace: { fastS: 324, slowS: 356 } },
    },
  ],
};

function sink(...responses: (Response | Error)[]) {
  const fetcher = vi.fn<typeof fetch>(() => {
    const next = responses.shift();
    if (!next) throw new Error('Thiếu phản hồi giả');
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  });
  return { fetcher, target: intervalsWorkoutSink({ apiKey, fetcher }) };
}

describe('intervalsWorkoutSink', () => {
  it('upsert theo uid bằng Basic auth, không theo chuyển hướng, có thời hạn', async () => {
    const { fetcher, target } = sink(Response.json([{ id: 7, uid: workout.uid, type: 'Run' }]));
    const result = await target.upsert([workout]);
    expect(result).toEqual({ ok: true, value: new Map([[workout.uid, '7']]) });

    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe('https://intervals.icu/api/v1/athlete/0/events/bulk?upsertOnUid=true');
    expect(init).toMatchObject({ method: 'POST', redirect: 'manual' });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(new Headers(init?.headers).get('Authorization')).toBe(
      `Basic ${btoa(`API_KEY:${apiKey}`)}`,
    );
    expect(JSON.parse(init?.body as string)).toEqual([
      {
        uid: workout.uid,
        category: 'WORKOUT',
        type: 'Run',
        start_date_local: '2026-12-18T00:00:00',
        name: 'Chạy nhẹ',
        description: '- Vùng E 5000mtr 5:56-5:24/km Pace',
      },
    ]);
  });

  it.each([
    [401, 'unauthorized'],
    [403, 'unauthorized'],
    [429, 'rate_limited'],
    [422, 'rejected'],
    [302, 'network'],
    [500, 'network'],
  ])('HTTP %i thành %s', async (status, error) => {
    const { target } = sink(new Response(null, { status }));
    expect(await target.upsert([workout])).toEqual({ ok: false, error });
  });

  it('mất mạng, JSON hỏng hoặc phản hồi thiếu uid đều là lỗi, không coi là đã gửi', async () => {
    expect(await sink(new TypeError('mất mạng')).target.upsert([workout])).toEqual({
      ok: false,
      error: 'network',
    });
    for (const response of [
      new Response('<html>'),
      Response.json({ id: 7 }),
      Response.json([{ id: 7, uid: 'uid-khac' }]),
    ])
      expect(await sink(response).target.upsert([workout])).toEqual({
        ok: false,
        error: 'invalid_response',
      });
  });

  it('xoá theo ID; bài chưa có ID thì tìm đúng uid, không đụng sự kiện khác', async () => {
    const { fetcher, target } = sink(
      Response.json([
        { id: 8, uid: 'mat-phan-hoi' },
        { id: 9, uid: 'cua-penn' },
        { id: 10, uid: null },
      ]),
      Response.json({ eventsDeleted: 2 }),
    );
    expect(
      await target.remove([
        { uid: 'da-luu', date: '2026-12-18', eventId: '7' },
        { uid: 'mat-phan-hoi', date: '2026-12-20', eventId: null },
      ]),
    ).toEqual({ ok: true, value: undefined });
    expect(fetcher.mock.calls[0]![0]).toBe(
      'https://intervals.icu/api/v1/athlete/0/events?oldest=2026-12-14&newest=2026-12-26&category=WORKOUT',
    );
    const [url, init] = fetcher.mock.calls[1]!;
    expect(url).toBe('https://intervals.icu/api/v1/athlete/0/events/bulk-delete');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(init?.body as string)).toEqual([{ id: 7 }, { id: 8 }]);
  });
});
