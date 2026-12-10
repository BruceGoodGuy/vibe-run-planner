import {
  Button,
  Card,
  IconCalendar,
  IconChart,
  IconHome,
  IconInbox,
  IconShield,
  TabBar,
  type TabItem,
} from '@run-planner/ui';
import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import {
  LoginScreen,
  SecurityScreen,
  SetupScreen,
  authApi,
  type MeResponse,
} from '../features/auth';
import { PwaNotices, clearOfflineData, useInstall, useOnline, useServiceWorker } from '../pwa';

const SECURITY_PATH = '/settings/security';
const tabs: ReadonlyArray<TabItem> = [
  { href: '/', label: 'Hôm nay', icon: <IconHome /> },
  { href: '/plans', label: 'Plan', icon: <IconCalendar />, disabled: true },
  { href: '/insights', label: 'Chỉ số', icon: <IconChart />, disabled: true },
  { href: '/proposals', label: 'Đề xuất', icon: <IconInbox />, disabled: true },
  { href: SECURITY_PATH, label: 'Cài đặt', icon: <IconShield /> },
];

type View =
  | { readonly kind: 'loading' }
  | { readonly kind: 'signed-out' }
  /** Không gọi được máy chủ: hiện khung app (từ service worker) thay vì màn đăng nhập. */
  | { readonly kind: 'offline' }
  | { readonly kind: 'signed-in'; readonly me: MeResponse };

/** Đường dẫn hiện tại, đổi bằng `navigate` cho luồng đăng nhập và đăng xuất. */
function usePath() {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const navigate = useCallback((to: string) => {
    window.history.pushState(null, '', to);
    setPath(to);
  }, []);
  return { path, navigate };
}

async function loadView(): Promise<View> {
  const me = await authApi.me();
  if (me.ok) return { kind: 'signed-in', me: me.value };
  if (me.error.code === 'network') return { kind: 'offline' };
  // Phiên hết hạn hoặc bị thu hồi từ máy khác: bỏ dữ liệu đã lưu cho offline.
  if (me.error.status === 401 || me.error.status === 403) await clearOfflineData();
  return { kind: 'signed-out' };
}

/** Cổng đăng nhập: chưa có phiên thì hiện màn đăng nhập (hoặc thiết lập ở `/setup`). */
export function App() {
  const { path, navigate } = usePath();
  const [view, setView] = useState<View>({ kind: 'loading' });
  const online = useOnline();
  const install = useInstall();
  const serviceWorker = useServiceWorker();

  const refresh = useCallback(async () => {
    setView(await loadView());
  }, []);

  useEffect(() => {
    let live = true;
    void loadView().then((v) => {
      if (live) setView(v);
    });
    return () => {
      live = false;
    };
  }, []);

  // Có mạng lại sau khi mở app offline: hỏi lại máy chủ để biết đã đăng nhập chưa.
  const offlineView = view.kind === 'offline';
  useEffect(() => {
    if (!offlineView) return;
    const onOnline = () => void refresh();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [offlineView, refresh]);

  const signedIn = useCallback(() => {
    navigate('/');
    void refresh();
  }, [navigate, refresh]);

  const signedOut = useCallback(() => {
    navigate('/');
    setView({ kind: 'signed-out' });
    void clearOfflineData();
  }, [navigate]);

  function onNavigationClick(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    const to = event.currentTarget.pathname;
    if (to !== path) navigate(to);
  }

  if (view.kind === 'loading') return <main aria-busy="true" />;
  const notices = <PwaNotices online={online} {...install} {...serviceWorker} />;
  if (view.kind === 'signed-out') {
    return path === '/setup' ? (
      <SetupScreen onSignedIn={signedIn} />
    ) : (
      <LoginScreen onSignedIn={signedIn}>{notices}</LoginScreen>
    );
  }
  const inSettings = path === SECURITY_PATH;

  return (
    <div className="app-shell flex min-h-[100dvh] flex-col">
      <div className="flex min-w-0 grow flex-col">
        {inSettings ? (
          <SecurityScreen onSignedOut={signedOut}>{notices}</SecurityScreen>
        ) : (
          <main className="mx-auto box-border flex w-full max-w-[430px] flex-col gap-4 px-5 pt-[max(20px,env(safe-area-inset-top))] pb-6">
            <h1 className="m-0 text-[28px] font-bold">Hôm nay</h1>
            {notices}
            {view.kind === 'offline' ? (
              <Card as="div">
                <p className="m-0 text-base text-ink-2">
                  Chưa tải được dữ liệu vì đang offline. App sẽ tự tải lại khi có mạng.
                </p>
              </Card>
            ) : (
              <Card as="div">
                <p className="m-0 text-base text-ink-2">Xin chào, {view.me.user.displayName}.</p>
                <Button href={SECURITY_PATH} variant="secondary" onClick={onNavigationClick}>
                  Cài đặt bảo mật
                </Button>
              </Card>
            )}
          </main>
        )}
      </div>
      <TabBar
        items={tabs}
        currentHref={inSettings ? SECURITY_PATH : '/'}
        onTabClick={onNavigationClick}
        className="app-tabs"
      />
    </div>
  );
}
