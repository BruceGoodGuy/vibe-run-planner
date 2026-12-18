/**
 * Web Push trong service worker (T30). Push không kèm dữ liệu: hỏi `/api/push/message` bằng cookie
 * phiên để lấy nội dung. Lỗi mạng hay hết phiên thì vẫn phải hiện thông báo (iOS thu hồi quyền nếu
 * nhận push mà không hiện gì), nên dùng nội dung chung.
 */
export interface PushNotice {
  readonly title: string;
  readonly body: string;
  /** Đường dẫn trong app, luôn bắt đầu bằng một `/`. */
  readonly url: string;
  readonly badge: number | null;
}

export const FALLBACK_NOTICE: PushNotice = {
  title: 'Run Planner',
  body: 'Mở app để xem hôm nay.',
  url: '/',
  badge: null,
};

const isAppPath = (value: unknown): value is string =>
  typeof value === 'string' && /^\/(?!\/)[^\s\\]*$/u.test(value);

/** Kiểm nội dung máy chủ trả về; sai hình dạng thì dùng nội dung chung. */
export function parseNotice(data: unknown): PushNotice {
  if (typeof data !== 'object' || data === null) return FALLBACK_NOTICE;
  const { title, body, url, badge } = data as Record<string, unknown>;
  if (typeof title !== 'string' || title.length === 0 || typeof body !== 'string')
    return FALLBACK_NOTICE;
  return {
    title: title.slice(0, 80),
    body: body.slice(0, 200),
    url: isAppPath(url) ? url : '/',
    badge: typeof badge === 'number' && Number.isInteger(badge) && badge >= 0 ? badge : null,
  };
}

export async function fetchNotice(
  fetcher: (request: Request) => Promise<Response>,
  origin: string,
) {
  try {
    const response = await fetcher(
      new Request(new URL('/api/push/message', origin), {
        credentials: 'same-origin',
        cache: 'no-store',
      }),
    );
    return response.ok ? parseNotice(await response.json()) : FALLBACK_NOTICE;
  } catch {
    return FALLBACK_NOTICE;
  }
}

/** Đường dẫn cần mở khi bấm thông báo: chỉ nhận đường dẫn trong app. */
export const noticeUrl = (data: unknown, origin: string): string => {
  const url = (data as { url?: unknown } | null)?.url;
  return new URL(isAppPath(url) ? url : '/', origin).href;
};
