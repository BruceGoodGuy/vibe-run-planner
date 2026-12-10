import type { LoginLogResponse, PasskeyDto, SessionDto } from '@run-planner/contracts';
import { Card } from '@run-planner/ui';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { authApi } from './api';
import { formatDate, formatDayMonth, formatLoginTime } from './format';

/** Hàng kẻ của màn mẫu: cao tối thiểu 56 px, kẻ `#D9E0EC`; hàng đầu không kẻ. */
const ROW =
  'flex min-h-14 items-center justify-between gap-3 border-t border-track py-2 first:border-t-0';

/** Một hàng kẻ lưới trong card: nội dung bên trái, hành động bên phải. */
function Row({ title, sub, aside }: { title: ReactNode; sub?: ReactNode; aside?: ReactNode }) {
  return (
    <li className={ROW}>
      <div className="min-w-0">
        <div className="text-[15px]">{title}</div>
        {sub && <div className="text-[13px] text-ink-2">{sub}</div>}
      </div>
      {aside}
    </li>
  );
}

/** Nút dạng chữ đậm trong card (như màn mẫu), vùng bấm cao 48 px. */
const linkButton = (color: string) =>
  `min-h-12 cursor-pointer border-0 bg-transparent p-0 text-[15px] font-bold disabled:cursor-not-allowed disabled:opacity-60 ${color}`;

/** Nút viền của màn mẫu (`.btn`): cao 44 px, bo 10 px, viền `#D9E0EC`, chữ 14 px. */
const ROW_BUTTON =
  'min-h-11 shrink-0 cursor-pointer rounded-[10px] border border-track bg-white px-3.5 text-sm text-ink hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-60';

/** Khối của màn mẫu: tiêu đề in hoa nằm ngoài, phía trên card. */
function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="m-0 px-1 text-[13px] font-bold uppercase tracking-[0.06em] text-ink-2">
        {title}
      </h2>
      <Card as="div" className="gap-0! px-4! py-1!">
        {children}
      </Card>
    </section>
  );
}

const NOTICE = 'm-0 mt-3 rounded-xl px-3.5 py-3 text-sm font-semibold';

const loadLists = () => Promise.all([authApi.listPasskeys(), authApi.listSessions()]);

type Notice = { readonly kind: 'ok' | 'error'; readonly text: string };
type LoginEntry = LoginLogResponse['entries'][number];

const LOGIN_RESULT = {
  ok: { label: 'Thành công', color: 'text-good' },
  fail: { label: 'Thất bại', color: 'text-err' },
  locked: { label: 'Bị chặn', color: 'text-err' },
} satisfies Record<LoginEntry['result'], { label: string; color: string }>;

function LoginLog({ entries }: { entries: LoginEntry[] | 'error' | null }) {
  if (entries === null) return <p className="m-0 py-4 text-sm text-ink-2">Đang tải…</p>;
  if (entries === 'error') {
    return <p className="m-0 py-4 text-sm text-err">Không tải được nhật ký đăng nhập.</p>;
  }
  if (entries.length === 0) {
    return <p className="m-0 py-4 text-sm text-ink-2">Chưa có lượt đăng nhập nào.</p>;
  }
  return (
    <ul className="m-0 list-none p-0" role="list">
      {entries.map(({ id, at, method, result, deviceLabel, country }) => (
        <Row
          key={id}
          title={[
            method === 'passkey' ? 'Passkey' : 'Mã khôi phục',
            deviceLabel || (method === 'passkey' ? 'Thiết bị không rõ' : null),
          ]
            .filter(Boolean)
            .join(' · ')}
          sub={
            <>
              <time dateTime={at} className="tabular-nums">
                {formatLoginTime(at)}
              </time>
              {country && ` · ${country}`}
            </>
          }
          aside={
            <span className={`shrink-0 text-[13px] font-semibold ${LOGIN_RESULT[result].color}`}>
              {LOGIN_RESULT[result].label}
            </span>
          }
        />
      ))}
    </ul>
  );
}

/** Cài đặt passkey, các phiên đang dùng và nhật ký đăng nhập theo MSecurity. */
export function SecurityScreen({
  onSignedOut,
  children,
}: {
  onSignedOut: () => void;
  children: ReactNode;
}) {
  const [passkeys, setPasskeys] = useState<PasskeyDto[] | null>(null);
  const [sessions, setSessions] = useState<SessionDto[] | null>(null);
  const [loginLog, setLoginLog] = useState<LoginEntry[] | 'error' | null>(null);
  const [loginLogRevision, setLoginLogRevision] = useState(0);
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
  const reload = async () => {
    setLoginLogRevision((revision) => revision + 1);
    apply(await loadLists());
  };

  useEffect(() => {
    let live = true;
    void loadLists().then((lists) => {
      if (live) apply(lists);
    });
    return () => {
      live = false;
    };
  }, [apply]);

  useEffect(() => {
    let live = true;
    void authApi.listLoginLog().then((log) => {
      if (!live) return;
      if (!log.ok && log.error.status === 401) {
        onSignedOut();
        return;
      }
      setLoginLog(log.ok ? log.value : 'error');
    });
    return () => {
      live = false;
    };
  }, [loginLogRevision, onSignedOut]);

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
    setNotice(null);
    const res = await authApi.signOut();
    if (res.ok) return onSignedOut();
    // Không báo đã đăng xuất khi máy chủ chưa thu hồi phiên: cookie vẫn dùng được (T03, offline).
    setBusy(false);
    setNotice({
      kind: 'error',
      text: res.error.code === 'network' ? 'Cần kết nối mạng để đăng xuất.' : res.error.message,
    });
  }

  return (
    <main className="mx-auto box-border flex w-full max-w-[430px] flex-col gap-5 px-5 pt-[max(20px,env(safe-area-inset-top))] pb-6">
      {/* Hai vùng thông báo luôn có sẵn (để trình đọc màn hình bắt được thay đổi) và không chiếm
          chỗ khi rỗng, vì nằm trong khối không có gap. */}
      <div>
        <h1 className="m-0 text-[28px] font-bold">Cài đặt</h1>
        <div role="status">
          {notice?.kind === 'ok' && (
            <p className={`${NOTICE} bg-good-bg text-good`}>{notice.text}</p>
          )}
        </div>
        <div role="alert">
          {notice?.kind === 'error' && (
            <p className={`${NOTICE} bg-err-bg text-err`}>{notice.text}</p>
          )}
        </div>
      </div>

      {children}

      <Block id="security-passkeys" title="Passkey">
        {passkeys === null ? (
          <p className="m-0 py-4 text-sm text-ink-2">Đang tải…</p>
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
                    <button
                      type="button"
                      className={ROW_BUTTON}
                      disabled={busy}
                      aria-label={`Xoá passkey ${p.deviceLabel ?? ''} thêm ${formatDate(p.createdAt)}`}
                      onClick={() => void run(() => authApi.removePasskey(p.id), 'Đã xoá passkey.')}
                    >
                      Xoá
                    </button>
                  )
                }
              />
            ))}
            <li className={ROW}>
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
      </Block>

      <Block id="security-sessions" title="Phiên đăng nhập">
        {sessions === null ? (
          <p className="m-0 py-4 text-sm text-ink-2">Đang tải…</p>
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
                    <button
                      type="button"
                      className={ROW_BUTTON}
                      disabled={busy}
                      aria-label={`Đăng xuất phiên ${s.deviceLabel ?? ''} hoạt động ${formatDayMonth(s.lastSeenAt)}`}
                      onClick={() =>
                        void run(() => authApi.revokeSession(s.id), 'Đã đăng xuất phiên đó.')
                      }
                    >
                      Đăng xuất
                    </button>
                  )
                }
              />
            ))}
            {sessions.length > 1 && (
              <li className={ROW}>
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
      </Block>

      <Block id="security-login-log" title="Nhật ký đăng nhập">
        <LoginLog entries={loginLog} />
      </Block>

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
