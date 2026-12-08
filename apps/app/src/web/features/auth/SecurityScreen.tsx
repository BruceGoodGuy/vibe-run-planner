import type { PasskeyDto, SessionDto } from '@run-planner/contracts';
import { Button, Card } from '@run-planner/ui';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { authApi } from './api';
import { formatDate, formatDayMonth } from './format';

/** Một hàng kẻ lưới trong card: nội dung bên trái, hành động bên phải. */
function Row({ title, sub, aside }: { title: ReactNode; sub?: ReactNode; aside?: ReactNode }) {
  return (
    <li className="flex min-h-12 items-center justify-between gap-3 border-t border-hairline py-2 first:border-t-0">
      <div className="min-w-0">
        <div className="text-[15px] font-semibold">{title}</div>
        {sub && <div className="text-[13px] text-ink-2">{sub}</div>}
      </div>
      {aside}
    </li>
  );
}

/** Nút dạng chữ đậm trong card (như màn mẫu), vùng bấm cao 48 px. */
const linkButton = (color: string) =>
  `min-h-12 cursor-pointer border-0 bg-transparent p-0 text-[15px] font-bold disabled:cursor-not-allowed disabled:opacity-60 ${color}`;

const loadLists = () => Promise.all([authApi.listPasskeys(), authApi.listSessions()]);

type Notice = { readonly kind: 'ok' | 'error'; readonly text: string };

/**
 * Hai khối PASSKEY và PHIÊN ĐĂNG NHẬP của `MSecurity`, cùng nút Đăng xuất. Mã khôi phục, nhật ký
 * đăng nhập (T07) và kết nối (T29) thêm vào màn này ở task sau.
 */
export function SecurityScreen({ onSignedOut }: { onSignedOut: () => void }) {
  const [passkeys, setPasskeys] = useState<PasskeyDto[] | null>(null);
  const [sessions, setSessions] = useState<SessionDto[] | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = useCallback(
    ([p, s]: Awaited<ReturnType<typeof loadLists>>) => {
      // Phiên vừa hết hạn hoặc bị thu hồi ở máy khác: quay về màn đăng nhập.
      if ((!p.ok && p.error.status === 401) || (!s.ok && s.error.status === 401)) {
        onSignedOut();
        return;
      }
      if (p.ok) setPasskeys(p.value);
      if (s.ok) setSessions(s.value);
      if (!p.ok || !s.ok)
        setNotice({ kind: 'error', text: 'Không tải được dữ liệu. Thử lại sau.' });
    },
    [onSignedOut],
  );
  const reload = async () => apply(await loadLists());

  useEffect(() => {
    let live = true;
    void loadLists().then((lists) => {
      if (live) apply(lists);
    });
    return () => {
      live = false;
    };
  }, [apply]);

  async function run(
    action: () => Promise<{ ok: boolean; error?: { message: string } }>,
    done: string,
  ) {
    setBusy(true);
    setNotice(null);
    const res = await action();
    setBusy(false);
    setNotice(
      res.ok ? { kind: 'ok', text: done } : { kind: 'error', text: res.error?.message ?? '' },
    );
    await reload();
  }

  async function signOut() {
    setBusy(true);
    await authApi.signOut();
    onSignedOut();
  }

  return (
    <main className="mx-auto box-border flex w-full max-w-[430px] flex-col gap-5 px-5 pt-[max(20px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]">
      <h1 className="m-0 text-[28px] font-bold">Cài đặt</h1>

      <div aria-live="polite">
        {notice && (
          <p
            role={notice.kind === 'error' ? 'alert' : 'status'}
            className={
              notice.kind === 'error'
                ? 'm-0 rounded-xl bg-err-bg px-3.5 py-3 text-sm font-semibold text-err'
                : 'm-0 rounded-xl bg-good-bg px-3.5 py-3 text-sm font-semibold text-good'
            }
          >
            {notice.text}
          </p>
        )}
      </div>

      <Card title="Passkey">
        {passkeys === null ? (
          <p className="m-0 text-sm text-ink-2">Đang tải…</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {passkeys.map((p) => (
              <Row
                key={p.id}
                title={p.deviceLabel ?? 'Passkey'}
                sub={[
                  `thêm ${formatDate(p.createdAt)}`,
                  p.lastUsedAt ? `dùng lần cuối ${formatDayMonth(p.lastUsedAt)}` : null,
                  p.backedUp ? 'đồng bộ' : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                aside={
                  passkeys.length > 1 && (
                    <Button
                      variant="ghost"
                      disabled={busy}
                      aria-label={`Xoá passkey ${p.deviceLabel ?? ''} thêm ${formatDate(p.createdAt)}`}
                      onClick={() => void run(() => authApi.removePasskey(p.id), 'Đã xoá passkey.')}
                    >
                      Xoá
                    </Button>
                  )
                }
              />
            ))}
            <li className="border-t border-hairline pt-2">
              <button
                type="button"
                className={linkButton('text-cobalt')}
                disabled={busy}
                onClick={() => void run(() => authApi.addPasskey(), 'Đã thêm passkey.')}
              >
                + Thêm passkey cho thiết bị khác
              </button>
            </li>
          </ul>
        )}
      </Card>

      <Card title="Phiên đăng nhập">
        {sessions === null ? (
          <p className="m-0 text-sm text-ink-2">Đang tải…</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {sessions.map((s) => (
              <Row
                key={s.id}
                title={s.deviceLabel ?? 'Thiết bị không rõ'}
                sub={
                  s.current
                    ? `Phiên này · hết hạn ${formatDayMonth(s.expiresAt)}`
                    : `Hoạt động ${formatDayMonth(s.lastSeenAt)}`
                }
                aside={
                  s.current ? (
                    <span className="text-[13px] font-semibold text-good">Đang dùng</span>
                  ) : (
                    <Button
                      variant="ghost"
                      disabled={busy}
                      aria-label={`Đăng xuất phiên ${s.deviceLabel ?? ''} hoạt động ${formatDayMonth(s.lastSeenAt)}`}
                      onClick={() =>
                        void run(() => authApi.revokeSession(s.id), 'Đã đăng xuất phiên đó.')
                      }
                    >
                      Đăng xuất
                    </Button>
                  )
                }
              />
            ))}
            {sessions.length > 1 && (
              <li className="border-t border-hairline pt-2">
                <button
                  type="button"
                  className={linkButton('text-err')}
                  disabled={busy}
                  onClick={() =>
                    void run(() => authApi.revokeOtherSessions(), 'Đã đăng xuất mọi thiết bị khác.')
                  }
                >
                  Đăng xuất mọi thiết bị khác
                </button>
              </li>
            )}
          </ul>
        )}
      </Card>

      <button
        type="button"
        disabled={busy}
        onClick={() => void signOut()}
        className="min-h-[52px] cursor-pointer rounded-[14px] border border-track bg-white text-base font-semibold text-err"
      >
        Đăng xuất
      </button>
    </main>
  );
}
