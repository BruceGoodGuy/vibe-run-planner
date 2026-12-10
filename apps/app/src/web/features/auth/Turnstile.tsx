import { useEffect, useRef } from 'react';

/*
 * Widget Cloudflare Turnstile (T07), nạp kiểu `render=explicit`. CSP đã cho phép
 * `challenges.cloudflare.com` ở `script-src` và `frame-src` (SECURITY §2).
 * https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/
 */

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface TurnstileApi {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      language: string;
      size: 'flexible';
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
    },
  ): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    const fail = () => {
      loading = null;
      script.remove();
      reject(new Error('turnstile'));
    };
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : fail());
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}

/**
 * Ô xác minh. `onToken(null)` khi token hết hạn hay lỗi. Đổi `resetKey` để lấy token mới sau mỗi lần
 * gửi (token chỉ dùng được một lần).
 */
export function Turnstile({
  siteKey,
  action,
  resetKey,
  onToken,
  onLoadError,
}: {
  siteKey: string;
  action: string;
  resetKey: number;
  onToken: (token: string | null) => void;
  onLoadError: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<{ api: TurnstileApi; id: string } | null>(null);
  const handlers = useRef({ onToken, onLoadError });
  useEffect(() => {
    handlers.current = { onToken, onLoadError };
  });

  useEffect(() => {
    let live = true;
    loadTurnstile().then(
      (api) => {
        if (!live || !container.current) return;
        const id = api.render(container.current, {
          sitekey: siteKey,
          action,
          language: 'vi',
          size: 'flexible',
          callback: (token) => handlers.current.onToken(token),
          'expired-callback': () => handlers.current.onToken(null),
          'error-callback': () => handlers.current.onToken(null),
        });
        widget.current = { api, id };
      },
      () => {
        if (live) handlers.current.onLoadError();
      },
    );
    return () => {
      live = false;
      if (widget.current) widget.current.api.remove(widget.current.id);
      widget.current = null;
    };
  }, [siteKey, action]);

  useEffect(() => {
    if (resetKey === 0 || !widget.current) return;
    handlers.current.onToken(null);
    widget.current.api.reset(widget.current.id);
  }, [resetKey]);

  // Khung của màn mẫu: viền đứt; widget (cao 65 px) giãn hết bề ngang, cách viền 4 px.
  return (
    <div
      ref={container}
      data-testid="turnstile"
      className="flex min-h-[72px] flex-col justify-center rounded-xl border border-dashed border-on-cobalt-line p-1 [&>*]:w-full"
    />
  );
}
