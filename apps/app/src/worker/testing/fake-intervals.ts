// Chỉ dùng trong test: lịch intervals.icu giả sau `fetch`, giữ sự kiện theo `uid` như bản thật.

interface FakeEvent {
  readonly id: number;
  readonly uid: string;
  readonly start_date_local: string;
  readonly name: string;
  readonly description: string;
}

interface FakeIntervals {
  readonly events: Map<string, FakeEvent>;
  readonly calls: string[];
  /** Chạy trước khi ghi. Trả `Response` để thay phản hồi. */
  before: ((body: FakeEvent[]) => Response | undefined | Promise<undefined>) | undefined;
  /** Ghi xong rồi mới mất phản hồi. */
  loseResponse: boolean;
  readonly fetcher: typeof fetch;
}

export function fakeIntervals(): FakeIntervals {
  const events = new Map<string, FakeEvent>();
  const calls: string[] = [];
  let nextId = 1;
  const server: FakeIntervals = {
    events,
    calls,
    before: undefined,
    loseResponse: false,
    fetcher: async (input, init) => {
      const url = new URL(input as string);
      if (url.origin !== 'https://intervals.icu') throw new Error(`Gọi sai nơi: ${url.origin}`);
      const method = init?.method ?? 'GET';
      // Đọc activity và wellness của cron đồng bộ (T62): không có dữ liệu mới.
      if (!url.pathname.includes('/events')) return Response.json([]);
      calls.push(`${method} ${url.pathname.split('/events')[1]}`);
      const body = init?.body ? (JSON.parse(init.body as string) as FakeEvent[]) : [];
      const early = await server.before?.(body);
      if (early) return early;
      if (method === 'GET') return Response.json([...events.values()]);
      if (method === 'PUT') {
        const ids = new Set(body.map(({ id }) => id));
        for (const [uid, { id }] of events) if (ids.has(id)) events.delete(uid);
        return Response.json({ eventsDeleted: ids.size });
      }
      const saved = body.map((event) => ({
        ...event,
        id: events.get(event.uid)?.id ?? nextId++,
      }));
      for (const event of saved) events.set(event.uid, event);
      if (server.loseResponse) throw new TypeError('mất phản hồi');
      return Response.json(saved);
    },
  };
  return server;
}
