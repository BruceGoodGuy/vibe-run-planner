import type {
  LoginLogResponse,
  PasskeyDto,
  RecoveryStatusResponse,
  SessionDto,
} from '@run-planner/contracts';
import {
  Button,
  ConfirmDialog,
  IconClock,
  IconInfo,
  IconInbox,
  IconSwap,
  IconKey,
  IconSettings,
  IconShield,
  ListGroup,
  ListRow,
  useToast,
} from '@run-planner/ui';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type MouseEventHandler,
  type ReactNode,
} from 'react';
import { PLAN_DATA_PATH } from '../../lib/plan-attempt';
import { useOnline } from '../../pwa/use-online';
import { AddPasskeySheet } from './AddPasskeySheet';
import { authApi, type ApiFailure } from './api';
import { formatDate, formatDayMonth, formatLoginTime } from './format';
import { ConnectionsList } from '../connections';
import { disablePush, NotificationsSetting } from '../notifications';
import { SettingsAppearance } from './SettingsAppearance';

const SECTIONS = [
  { id: 'settings-theme', label: 'Giao diện', icon: IconSettings },
  { id: 'settings-profile', label: 'Hồ sơ và race', icon: ProfileIcon },
  { id: 'security-passkeys', label: 'Passkey', icon: IconKey },
  { id: 'security-recovery', label: 'Mã khôi phục', icon: IconShield },
  { id: 'security-sessions', label: 'Phiên đăng nhập', icon: IconClock },
  { id: 'security-login-log', label: 'Nhật ký đăng nhập', icon: IconInfo },
  { id: 'settings-notifications', label: 'Thông báo', icon: IconInbox },
  { id: 'settings-connections', label: 'Kết nối', icon: IconSwap },
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];
type Loadable<T> = T | 'error' | undefined;
type ApiResult<T> = { ok: true; value: T } | { ok: false; error: ApiFailure };
type Confirmation = {
  title: string;
  description: string | ((remaining: number | undefined) => string);
  label: string;
  danger?: boolean;
  action: () => Promise<void>;
};
const LOADING = 'Đang tải…';

function ProfileIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="10" r="2.5" />
      <path d="M8 16c1.2-2 6.8-2 8 0" />
    </svg>
  );
}

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="settings-section" tabIndex={-1}>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  );
}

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

function LoginLog({ log }: { log: Loadable<LoginLogResponse> }) {
  if (log === undefined) return <ListRow title={LOADING} />;
  if (log === 'error') {
    return <ListRow title="Không tải được nhật ký đăng nhập." />;
  }
  const items: LogItem[] = [
    ...log.entries.map((entry) => ({ kind: 'login' as const, at: entry.at, entry })),
    ...log.events.map((event) => ({ kind: 'event' as const, at: event.at, event })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  if (items.length === 0) {
    return <ListRow title="Chưa có lượt đăng nhập nào." />;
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
    <>
      {items.map((item) => {
        if (item.kind === 'event') {
          const meta = SECURITY_EVENT[item.event.event];
          return (
            <ListRow
              key={`event-${item.event.id}`}
              title={meta.title}
              description={time(item.at)}
              value={status(meta.label, meta.color)}
            />
          );
        }
        const { id, method, result, deviceLabel, country } = item.entry;
        return (
          <ListRow
            key={id}
            title={[
              method === 'passkey' ? 'Passkey' : 'Mã khôi phục',
              deviceLabel || (method === 'passkey' ? 'Thiết bị không rõ' : null),
            ]
              .filter(Boolean)
              .join(' · ')}
            description={
              <>
                {time(item.at)}
                {country && ` · ${country}`}
              </>
            }
            value={status(LOGIN_RESULT[result].label, LOGIN_RESULT[result].color)}
          />
        );
      })}
    </>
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
    <li className="flex flex-col gap-3 border-t border-hairline px-4 py-3">
      <p className="m-0 text-sm font-semibold text-err">
        Mã chỉ hiện lần này. Lưu cả 10 mã vào trình quản lý mật khẩu trước khi rời trang.
      </p>
      <ol aria-label="Mã khôi phục mới" className="m-0 flex list-none flex-col gap-1.5 p-0">
        {codes.map((code) => (
          <li key={code} className="font-mono text-[15px] leading-snug tabular-nums">
            {/* Chỉ xuống dòng sau dấu "-" giữa các nhóm 4 ký tự, để chép tay không lẫn nhóm. */}
            {code.split('-').map((group, i, all) => (
              <span key={i} className="inline-block whitespace-nowrap">
                {group}
                {i < all.length - 1 ? '-' : ''}
              </span>
            ))}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void copy()}>
          {copied ? 'Đã chép' : 'Chép cả 10 mã'}
        </Button>
        <Button variant="secondary" onClick={onSaved}>
          Tôi đã lưu xong
        </Button>
      </div>
    </li>
  );
}

export function SecurityScreen({
  onSignedOut,
  onOpenPlanData,
  children,
}: {
  onSignedOut: () => void;
  onOpenPlanData: MouseEventHandler<HTMLAnchorElement>;
  children: ReactNode;
}) {
  const toast = useToast();
  const online = useOnline();
  const [passkeys, setPasskeys] = useState<Loadable<PasskeyDto[]>>();
  const [sessions, setSessions] = useState<Loadable<SessionDto[]>>();
  const [loginLog, setLoginLog] = useState<Loadable<LoginLogResponse>>();
  const [recovery, setRecovery] =
    useState<
      Loadable<Pick<NonNullable<RecoveryStatusResponse['summary']>, 'total' | 'remaining'> | null>
    >();
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string>();
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const confirmTrigger = useRef<{ button: HTMLElement; section: HTMLElement | null }>(undefined);
  const [busy, setBusy] = useState(false);
  const acting = useRef(false);
  const mounted = useRef(false);
  const [activeSection, setActiveSection] = useState<SectionId>('settings-theme');

  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function reload() {
    setRevision((value) => value + 1);
  }

  useEffect(() => {
    let live = true;
    function receive<T>(setData: (value: T | 'error') => void) {
      return (result: ApiResult<T>) => {
        if (!live) return;
        if (!result.ok && result.error.status === 401) {
          live = false;
          onSignedOut();
        } else {
          setData(result.ok ? result.value : 'error');
        }
      };
    }
    void authApi.listPasskeys().then(receive(setPasskeys));
    void authApi.listSessions().then(receive(setSessions));
    void authApi.listLoginLog().then(receive(setLoginLog));
    void authApi.recoveryStatus().then(receive(setRecovery));
    return () => {
      live = false;
    };
  }, [onSignedOut, online, revision]);

  async function run<T>(
    action: () => Promise<ApiResult<T>>,
    done: string,
    {
      confirmed = false,
      onSuccess,
      unmountedNotice,
    }: { confirmed?: boolean; onSuccess?: (value: T) => void; unmountedNotice?: string } = {},
  ) {
    if (acting.current) return;
    acting.current = true;
    setBusy(true);
    setNotice(null);
    setDialogError(undefined);
    try {
      const result = await action();
      if (!mounted.current) {
        if (result.ok && unmountedNotice) toast.show({ title: unmountedNotice });
        return;
      }
      if (result.ok) {
        onSuccess?.(result.value);
        toast.show({ title: done });
        reload();
      } else if (result.error.status === 401) {
        onSignedOut();
      } else {
        if (result.error.code !== 'cancelled') reload();
        if (confirmed) {
          setDialogError(result.error.message);
          throw new Error('Thao tác trong hộp xác nhận chưa thành công.');
        }
        setNotice(result.error.message);
      }
    } finally {
      acting.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function signOut() {
    if (acting.current) return;
    acting.current = true;
    setBusy(true);
    setNotice(null);
    try {
      // Máy đã đăng xuất không nhận thông báo của tài khoản này nữa (T30).
      await disablePush().catch(() => {});
      const result = await authApi.signOut();
      if (result.ok) {
        onSignedOut();
      } else {
        setNotice(
          result.error.code === 'network' ? 'Cần kết nối mạng để đăng xuất.' : result.error.message,
        );
      }
    } finally {
      acting.current = false;
      setBusy(false);
    }
  }

  function createCodes(confirmed: boolean) {
    return run(() => authApi.newRecoveryCodes(), 'Đã tạo bộ mã mới. Bộ cũ hết hiệu lực.', {
      confirmed,
      unmountedNotice: 'Bộ mã vừa tạo chưa được lưu. Vào Cài đặt để tạo lại.',
      onSuccess: (codes) => {
        // Khoá đường tạo lần đầu ngay khi API cấp mã, kể cả khi lần tải số mã sau đó còn chậm.
        setRecovery({ total: codes.length, remaining: codes.length });
        setNewCodes(codes);
      },
    });
  }

  function openConfirmation(event: MouseEvent<HTMLElement>, next: Confirmation) {
    const button = event.currentTarget;
    confirmTrigger.current = { button, section: button.closest('section') };
    setConfirmation(next);
    setDialogError(undefined);
    setConfirmOpen(true);
  }

  function goToSection(event: MouseEvent<HTMLAnchorElement>, id: SectionId) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
      return;
    const section = document.getElementById(id);
    if (!section) return;
    event.preventDefault();
    setActiveSection(id);
    section.focus({ preventScroll: true });
    section.scrollIntoView();
  }

  const profileRow = (
    <ListRow
      className="settings-profile-row"
      title={<span className="font-semibold">Hồ sơ và race</span>}
      description="Dữ liệu lập plan"
      icon={<ProfileIcon />}
      href={PLAN_DATA_PATH}
      onClick={onOpenPlanData}
    />
  );
  const settingsError = [passkeys, sessions, loginLog, recovery].includes('error');

  return (
    <main className="settings">
      <h1 className="m-0 text-large-title font-bold">Cài đặt</h1>
      {children}
      {notice && (
        <p role="alert" className="m-0 rounded-xl bg-err-bg px-4 py-3 text-subhead text-err">
          {notice}
        </p>
      )}
      {settingsError && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-err-bg px-4 py-2">
          <p className="m-0 text-subhead text-err">Không tải được toàn bộ dữ liệu cài đặt.</p>
          <Button variant="ghost" onClick={reload}>
            Thử lại
          </Button>
        </div>
      )}
      <ListGroup className="min-[900px]:hidden">{profileRow}</ListGroup>

      <div className="settings-layout">
        <nav aria-label="Mục lục cài đặt" className="settings-contents">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <a
              href={`#${id}`}
              key={id}
              aria-current={activeSection === id ? 'location' : undefined}
              onClick={(event) => goToSection(event, id)}
            >
              <Icon size={18} />
              {label}
            </a>
          ))}
        </nav>

        <div className="settings-content">
          <Block id="settings-theme" title="Giao diện">
            <SettingsAppearance />
          </Block>

          <div className="hidden min-[900px]:block">
            <Block id="settings-profile" title="Hồ sơ và race">
              <ListGroup>{profileRow}</ListGroup>
            </Block>
          </div>

          <Block id="security-passkeys" title="Passkey">
            <ListGroup>
              {passkeys === undefined ? (
                <ListRow title={LOADING} />
              ) : passkeys === 'error' ? (
                <ListRow title="Không tải được passkey." />
              ) : (
                <>
                  {passkeys.length === 0 && <ListRow title="Chưa có passkey." />}
                  {passkeys.map((passkey) => (
                    <ListRow
                      key={passkey.id}
                      icon={<IconKey size={18} />}
                      title={passkey.deviceLabel ?? 'Passkey'}
                      description={[
                        `thêm ${formatDate(passkey.createdAt)}`,
                        passkey.lastUsedAt
                          ? `dùng lần cuối ${formatDayMonth(passkey.lastUsedAt)}`
                          : null,
                        passkey.backedUp ? 'đồng bộ' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      value={
                        passkeys.length > 1 && (
                          <Button
                            variant="ghost"
                            className="text-err!"
                            disabled={busy}
                            aria-haspopup="dialog"
                            aria-label={`Xoá passkey ${passkey.deviceLabel ?? ''} thêm ${formatDate(passkey.createdAt)}`}
                            onClick={(event) =>
                              openConfirmation(event, {
                                title: 'Xoá passkey?',
                                description: 'Bạn sẽ không thể dùng passkey này để đăng nhập nữa.',
                                label: 'Xoá passkey',
                                danger: true,
                                action: () =>
                                  run(() => authApi.removePasskey(passkey.id), 'Đã xoá passkey.', {
                                    confirmed: true,
                                  }),
                              })
                            }
                          >
                            Xoá
                          </Button>
                        )
                      }
                    />
                  ))}
                  <AddPasskeySheet
                    disabled={busy}
                    onAdded={() => {
                      if (!mounted.current) return;
                      toast.show({ title: 'Đã thêm passkey.' });
                      reload();
                    }}
                    onUnauthorized={() => {
                      if (mounted.current) onSignedOut();
                    }}
                  />
                </>
              )}
            </ListGroup>
          </Block>

          <Block id="security-recovery" title="Mã khôi phục">
            <ListGroup>
              {recovery === undefined ? (
                <ListRow title={LOADING} />
              ) : recovery === 'error' ? (
                <ListRow title="Không tải được mã khôi phục." />
              ) : (
                <ListRow
                  icon={<IconShield size={18} />}
                  title={
                    recovery
                      ? `Còn ${recovery.remaining} / ${recovery.total} mã`
                      : 'Chưa có mã khôi phục'
                  }
                  description={
                    recovery
                      ? 'Lưu trong trình quản lý mật khẩu'
                      : 'Tạo 10 mã để vào lại khi mất điện thoại'
                  }
                  value={
                    recovery ? (
                      <Button
                        variant="ghost"
                        aria-haspopup="dialog"
                        disabled={busy || newCodes !== null}
                        onClick={(event) =>
                          openConfirmation(event, {
                            title: 'Tạo bộ mã khôi phục mới?',
                            description: (remaining) => {
                              const unused = remaining === undefined ? 'Các mã' : `${remaining} mã`;
                              return `10 mã mới thay cho bộ cũ. ${unused} chưa dùng sẽ hết hiệu lực ngay. Hãy lưu bộ mới vào trình quản lý mật khẩu.`;
                            },
                            label: 'Tạo bộ mã mới',
                            action: () => createCodes(true),
                          })
                        }
                      >
                        Tạo bộ mới
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        disabled={busy || newCodes !== null}
                        onClick={() => void createCodes(false)}
                      >
                        Tạo mã
                      </Button>
                    )
                  }
                />
              )}
              {newCodes && <NewCodes codes={newCodes} onSaved={() => setNewCodes(null)} />}
            </ListGroup>
          </Block>

          <Block id="security-sessions" title="Phiên đăng nhập">
            <ListGroup>
              {sessions === undefined ? (
                <ListRow title={LOADING} />
              ) : sessions === 'error' ? (
                <ListRow title="Không tải được phiên đăng nhập." />
              ) : (
                <>
                  {sessions.length === 0 && <ListRow title="Chưa có phiên đăng nhập." />}
                  {sessions.map((session) => (
                    <ListRow
                      key={session.id}
                      icon={<IconClock size={18} />}
                      title={session.deviceLabel ?? 'Thiết bị không rõ'}
                      description={
                        session.current
                          ? `Phiên này · hết hạn ${formatDayMonth(session.expiresAt)}`
                          : `Hoạt động ${formatDayMonth(session.lastSeenAt)}`
                      }
                      value={
                        session.current ? (
                          <span className="text-footnote font-semibold text-good">Đang dùng</span>
                        ) : (
                          <Button
                            variant="ghost"
                            className="text-err!"
                            disabled={busy}
                            aria-haspopup="dialog"
                            aria-label={`Đăng xuất phiên ${session.deviceLabel ?? ''} hoạt động ${formatDayMonth(session.lastSeenAt)}`}
                            onClick={(event) =>
                              openConfirmation(event, {
                                title: 'Đăng xuất phiên này?',
                                description: 'Thiết bị đó sẽ phải đăng nhập lại.',
                                label: 'Đăng xuất phiên',
                                danger: true,
                                action: () =>
                                  run(
                                    () => authApi.revokeSession(session.id),
                                    'Đã đăng xuất phiên đó.',
                                    {
                                      confirmed: true,
                                    },
                                  ),
                              })
                            }
                          >
                            Đăng xuất
                          </Button>
                        )
                      }
                    />
                  ))}
                  {sessions.length > 1 && (
                    <li className="border-t border-hairline px-2 py-1">
                      <Button
                        variant="ghost"
                        className="text-err!"
                        disabled={busy}
                        aria-haspopup="dialog"
                        onClick={(event) =>
                          openConfirmation(event, {
                            title: 'Đăng xuất mọi thiết bị khác?',
                            description: 'Bạn vẫn giữ phiên đăng nhập trên thiết bị này.',
                            label: 'Đăng xuất mọi thiết bị khác',
                            danger: true,
                            action: () =>
                              run(
                                () => authApi.revokeOtherSessions(),
                                'Đã đăng xuất mọi thiết bị khác.',
                                {
                                  confirmed: true,
                                },
                              ),
                          })
                        }
                      >
                        Đăng xuất mọi thiết bị khác
                      </Button>
                    </li>
                  )}
                </>
              )}
            </ListGroup>
          </Block>

          <Block id="security-login-log" title="Nhật ký đăng nhập">
            <ListGroup>
              <LoginLog log={loginLog} />
            </ListGroup>
          </Block>

          <Block id="settings-notifications" title="Thông báo">
            <NotificationsSetting />
          </Block>

          <Block id="settings-connections" title="Kết nối">
            <ConnectionsList />
          </Block>

          <Button
            variant="secondary"
            className="bg-card! text-err!"
            disabled={busy}
            onClick={() => void signOut()}
          >
            Đăng xuất
          </Button>
        </div>
      </div>
      {confirmation && (
        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={confirmation.title}
          description={
            typeof confirmation.description === 'function'
              ? confirmation.description(
                  recovery && recovery !== 'error' ? recovery.remaining : undefined,
                )
              : confirmation.description
          }
          confirmLabel={confirmation.label}
          danger={confirmation.danger}
          onConfirm={confirmation.action}
          errorMessage={dialogError}
          finalFocus={() => {
            const target = confirmTrigger.current;
            if (target?.button.isConnected && !target.button.matches(':disabled'))
              return target.button;
            return target?.section ?? true;
          }}
        />
      )}
    </main>
  );
}
