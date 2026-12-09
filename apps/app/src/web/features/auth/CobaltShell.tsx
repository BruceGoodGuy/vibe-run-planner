import type { ReactNode } from 'react';

/** Khung nền cobalt toàn màn của MLogin: tiêu đề ở trên, hành động dồn xuống đáy. */
export function CobaltShell({
  title,
  lead,
  children,
}: {
  title: string;
  lead: ReactNode;
  children: ReactNode;
}) {
  return (
    // Nền cobalt tràn hết bề ngang (desktop), nội dung giữ tối đa 430 px như màn mẫu.
    <div className="on-cobalt min-h-[100dvh] bg-cobalt text-white">
      <main className="mx-auto box-border flex min-h-[100dvh] w-full max-w-[430px] flex-col px-6 pt-[max(72px,calc(env(safe-area-inset-top)+32px))] pb-[max(40px,env(safe-area-inset-bottom))]">
        <div className="flex flex-col gap-3.5">
          <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
            <rect
              x="4"
              y="14"
              width="48"
              height="28"
              rx="14"
              fill="none"
              className="stroke-lime"
              strokeWidth="3"
            />
            <rect
              x="12"
              y="22"
              width="32"
              height="12"
              rx="6"
              fill="none"
              className="stroke-subtle"
              strokeWidth="2"
            />
          </svg>
          <h1 className="m-0 text-[32px] font-bold leading-[1.15]">{title}</h1>
          <p className="m-0 text-base leading-normal text-on-cobalt">{lead}</p>
        </div>
        <div className="mt-auto flex flex-col gap-3.5 pt-8">{children}</div>
      </main>
    </div>
  );
}

/** Thông báo lỗi trên nền cobalt (đọc ngay bằng trình đọc màn hình). */
export function CobaltAlert({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-xl border-[1.5px] border-err-bg bg-on-cobalt-surface px-3.5 py-3 text-sm leading-normal text-white"
    >
      {children}
    </div>
  );
}

export function PasskeyIcon({ className }: { className?: string }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="9" cy="8" r="4" />
      <path d="M3 20c0-3.3 2.7-6 6-6 1.4 0 2.7.5 3.7 1.3" />
      <circle cx="18" cy="15" r="2.5" />
      <path d="M18 17.5V21M18 19h2" />
    </svg>
  );
}
