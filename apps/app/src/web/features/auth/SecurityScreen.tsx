import type {
  LoginLogResponse,
  PasskeyDto,
  RecoveryStatusResponse,
  SessionDto,
} from '@run-planner/contracts';
import { Card, Segmented, type SegmentedOption } from '@run-planner/ui';
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { getTheme, setTheme, subscribeToTheme, type Theme } from '../../lib/theme';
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
  'min-h-11 shrink-0 cursor-pointer rounded-[10px] border border-track bg-card px-3.5 text-sm text-ink hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-60';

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
const THEME_OPTIONS: readonly SegmentedOption<Theme>[] = [
  { value: 'light', label: 'Sáng' },
  { value: 'dark', label: 'Tối' },
  { value: 'system', label: 'Theo hệ thống' },
];

const loadLists = () => Promise.all([authApi.listPasskeys(), authApi.listSessions()]);

type Notice = { readonly kind: 'ok' | 'error'; readonly text: string };
type LoginEntry = LoginLogResponse['entries'][number];
type SecurityEvent = LoginLogResponse['events'][number];

const LOGIN_RESULT = {
  ok: { label: 'Thành công', color: 'text-good' },
  fail: { label: 'Thất bại', color: 'text-err' },
  locked: { label: 'Bị chặn', color: 'text-err' },
} satisfies Record<LoginEntry['result'], { label: string; color: string }>;

/** Sự kiện bảo mật (T07) hiện xen trong nhật ký theo thời gian. */
const SECURITY_EVENT = {
  email_failed: {
    title: 'Email báo dùng mã khôi phục',
    label: 'Không gửi được',
    color: 'text-err',
  },
  passkey_added: { title: 'Passkey mới', label: 'Đã thêm', color: 'text-good' },
} satisfies Record<SecurityEvent['event'], { title: string; label: string; color: string }>;

type LogItem =
  | { readonly kind: 'login'; readonly at: string; readonly entry: LoginEntry }
  | { readonly kind: 'event'; readonly at: string; readonly event: SecurityEvent };

function LoginLog({ log }: { log: LoginLogResponse | 'error' | null }) {
  if (log === null) return <p className="m-0 py-4 text-sm text-ink-2">Đang tải…</p>;
  if (log === 'error') {
    return <p className="m-0 py-4 text-sm text-err">Không tải được nhật ký đăng nhập.</p>;
  }
  const items: LogItem[] = [
    ...log.entries.map((entry) => ({ kind: 'login' as const, at: entry.at, entry })),
    ...log.events.map((event) => ({ kind: 'event' as const, at: event.at, event })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  if (items.length === 0) {
    return <p className="m-0 py-4 text-sm text-ink-2">Chưa có lượt đăng nhập nào.</p>;
  }
  const time = (at: string) => (
    <time dateTime={at} className="tabular-nums">
      {formatLoginTime(at)}
    </time>
  );
  const status = (label: string, color: string) => (
    <span className={`shrink-0 text-[13px] font-semibold ${color}`}>{label}</span>
  );
  return (
    <ul className="m-0 list-none p-0" role="list">
      {items.map((item) => {
        if (item.kind === 'event') {
          const meta = SECURITY_EVENT[item.event.event];
          return (
            <Row
              key={`event-${item.event.id}`}
              title={meta.title}
              sub={time(item.at)}
              aside={status(meta.label, meta.color)}
            />
          );
        }
        const { id, method, result, deviceLabel, country } = item.entry;
        return (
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
                {time(item.at)}
                {country && ` · ${country}`}
              </>
            }
            aside={status(LOGIN_RESULT[result].label, LOGIN_RESULT[result].color)}
          />
        );
      })}
    </ul>
  );
}

/** Bộ mã vừa tạo: hiện đúng một lần, chép được, ẩn khi người dùng xác nhận đã lưu. */
function NewCodes({ codes, onSaved }: { codes: string[]; onSaved: () => void }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <li className="flex flex-col gap-3 border-t border-track py-3 first:border-t-0">
      <p className="m-0 text-sm font-semibold text-err">
        Mã chỉ hiện lần này. Lưu cả 10 mã vào trình quản lý mật khẩu trước khi rời trang.
      </p>
      <ol aria-label="Mã khôi phục mới" className="m-0 flex list-none flex-col gap-1.5 p-0">
        {codes.map((code) => (
          <li key={code} className="font-mono text-[15px] leading-snug tabular-nums">
            {/* Chỉ xuống dòng sau dấu "-" giữa các nhóm 4 ký tự, để chép tay không lẫn nhóm. */}
            {code.split('-').map((group, i, all) => (
              <span key={i} className="whitespace-nowrap">
                {group}
                {i < all.length - 1 ? '-' : ''}
              </span>
            ))}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={ROW_BUTTON} onClick={() => void copy()}>
          {copied ? 'Đã chép' : 'Chép cả 10 mã'}
        </button>
        <button type="button" className={ROW_BUTTON} onClick={onSaved}>
          Tôi đã lưu xong
        </button>
      </div>
    </li>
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
  const theme = useSyncExternalStore(subscribeToTheme, getTheme);
  const [passkeys, setPasskeys] = useState<PasskeyDto[] | null>(null);
  const [sessions, setSessions] = useState<SessionDto[] | null>(null);
  const [loginLog, setLoginLog] = useState<LoginLogResponse | 'error' | null>(null);
  const [recovery, setRecovery] = useState<
    RecoveryStatusResponse['summary'] | 'error' | undefined
  >();
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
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
    void authApi.recoveryStatus().then((res) => {
      if (live) setRecovery(res.ok ? res.value : 'error');
    });
    return () => {
      live = false;
    };
  }, [loginLogRevision, onSignedOut]);

  async function createCodes() {
    setBusy(true);
    setNotice(null);
    const res = await authApi.newRecoveryCodes();
    setBusy(false);
    if (res.ok) {
      setNewCodes(res.value);
      setNotice({ kind: 'ok', text: 'Đã tạo bộ mã mới. Bộ cũ hết hiệu lực.' });
    } else setNotice({ kind: 'error', text: res.error.message });
    await reload();
  }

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

      <Block id="settings-theme" title="Giao diện">
        <Segmented
          label="Giao diện"
          hideLabel
          options={THEME_OPTIONS}
          value={theme}
          onChange={setTheme}
        />
      </Block>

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

      <Block id="security-recovery" title="Mã khôi phục">
        {recovery === undefined ? (
          <p className="m-0 py-4 text-sm text-ink-2">Đang tải…</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {recovery === 'error' ? (
              <li className={ROW}>
                <p className="m-0 text-sm text-err">Không tải được mã khôi phục.</p>
              </li>
            ) : (
              <Row
                title={
                  recovery ? (
                    <span className="tabular-nums">{`Còn ${recovery.remaining} / ${recovery.total} mã`}</span>
                  ) : (
                    'Chưa có mã khôi phục'
                  )
                }
                sub={
                  recovery
                    ? 'Lưu trong trình quản lý mật khẩu'
                    : 'Tạo 10 mã để vào lại khi mất điện thoại'
                }
                aside={
                  <button
                    type="button"
                    className={ROW_BUTTON}
                    disabled={busy}
                    onClick={() => void createCodes()}
                  >
                    {recovery ? 'Tạo bộ mới' : 'Tạo mã'}
                  </button>
                }
              />
            )}
            {newCodes && <NewCodes codes={newCodes} onSaved={() => setNewCodes(null)} />}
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
        <LoginLog log={loginLog} />
      </Block>

      <button
        type="button"
        disabled={busy}
        onClick={() => void signOut()}
        className="min-h-[52px] cursor-pointer rounded-[14px] border border-track bg-card text-base font-semibold text-err"
      >
        Đăng xuất
      </button>
    </main>
  );
}
