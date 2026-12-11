import type { ProfilePatch } from '@run-planner/contracts';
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
  RECOVERY_PATH,
  RecoveryScreen,
  SecurityScreen,
  SetupScreen,
  authApi,
  type MeResponse,
} from '../features/auth';
import { CrazyFlow, PLAN_CHECK_PATH, PlanCheckScreen, isCrazyPath } from '../features/plans';
import { crazyPaths, raceDistances } from '../features/plans/crazy-format';
import { OnboardingScreen } from '../features/profile/OnboardingScreen';
import { PlanDataScreen } from '../features/profile/PlanDataScreen';
import { ONBOARDING_PATH } from '../features/profile/api';
import { PLAN_DATA_PATH } from '../lib/plan-attempt';
import { PwaNotices, clearOfflineData, useInstall, useOnline, useServiceWorker } from '../pwa';

const SECURITY_PATH = '/settings/security';
/** Hẹn giờ hỏi lại máy chủ khi đang ở khung offline: 5 s, 15 s, rồi mỗi phút. */
const RETRY_DELAYS_MS = [5_000, 15_000, 60_000];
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
  const navigate = useCallback((to: string, replace = false) => {
    if (replace) window.history.replaceState(null, '', to);
    else window.history.pushState(null, '', to);
    setPath(to);
    window.scrollTo(0, 0);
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
  const [attemptId, setAttemptId] = useState(() => crypto.randomUUID());
  const [checkFromData, setCheckFromData] = useState(false);
  const [savedRace, setSavedRace] = useState<ProfilePatch['race']>();
  const [crazyRace, setCrazyRace] =
    useState<Pick<NonNullable<ProfilePatch['race']>, 'date' | 'distanceM'>>();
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

  // Không tới được máy chủ: hỏi lại khi có mạng, khi app quay lại màn hình và theo hẹn giờ lùi
  // dần (máy có thể vẫn báo có mạng, ví dụ Wi-Fi cần đăng nhập, nên không chờ mỗi sự kiện online).
  const offlineView = view.kind === 'offline';
  useEffect(() => {
    if (!offlineView) return;
    const retry = () => void refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') retry();
    };
    let attempt = 0;
    let timer = 0;
    const schedule = () => {
      timer = window.setTimeout(
        () => {
          attempt += 1;
          retry();
          schedule();
        },
        RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)],
      );
    };
    schedule();
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [offlineView, refresh]);

  const signedIn = useCallback(() => {
    if (![PLAN_CHECK_PATH, PLAN_DATA_PATH, ONBOARDING_PATH].includes(path) && !isCrazyPath(path))
      navigate('/');
    void refresh();
  }, [navigate, path, refresh]);

  const signedOut = useCallback(() => {
    setAttemptId(crypto.randomUUID());
    setCheckFromData(false);
    setSavedRace(undefined);
    setCrazyRace(undefined);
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
    if (path === '/setup')
      return (
        <SetupScreen
          onSignedIn={() => {
            navigate(ONBOARDING_PATH, true);
            void refresh();
          }}
        />
      );
    if (path === RECOVERY_PATH) {
      return <RecoveryScreen onBack={() => navigate('/')} onSignedIn={signedIn} />;
    }
    return (
      <LoginScreen onSignedIn={signedIn} onUseRecoveryCode={onNavigationClick}>
        {notices}
      </LoginScreen>
    );
  }
  if (view.kind === 'signed-in' && path === ONBOARDING_PATH) {
    return <OnboardingScreen attemptId={attemptId} navigate={navigate} />;
  }
  if (view.kind === 'signed-in' && path === PLAN_DATA_PATH) {
    return (
      <PlanDataScreen
        key={attemptId}
        attemptId={attemptId}
        race={savedRace}
        proposedRace={crazyRace}
        onSaveRace={(race) => {
          setSavedRace(race);
          if (crazyRace) {
            setCrazyRace(
              raceDistances.some(({ value }) => Number(value) === race.distanceM)
                ? race
                : undefined,
            );
          }
        }}
        onContinue={() => {
          if (crazyRace && savedRace) navigate(crazyPaths.setup);
          else {
            setCheckFromData(true);
            navigate(PLAN_CHECK_PATH);
          }
        }}
        backHref={crazyRace ? crazyPaths.setup : '/'}
        backLabel={crazyRace ? 'Crazy mode' : 'Hôm nay'}
        onBackClick={onNavigationClick}
      />
    );
  }
  if (view.kind === 'signed-in' && path === PLAN_CHECK_PATH) {
    return (
      <PlanCheckScreen
        attemptId={checkFromData ? attemptId : undefined}
        backToData={checkFromData ? () => navigate(PLAN_DATA_PATH) : undefined}
      >
        <PwaNotices
          online={online}
          {...install}
          {...serviceWorker}
          showIosGuide={false}
          canInstall={false}
        />
      </PlanCheckScreen>
    );
  }
  if (view.kind === 'signed-in' && isCrazyPath(path)) {
    return (
      <CrazyFlow
        path={path}
        navigate={navigate}
        onBackClick={onNavigationClick}
        attemptId={attemptId}
        savedRace={savedRace}
        onCompleteProfile={(race) => {
          setCrazyRace(race);
          navigate(PLAN_DATA_PATH);
        }}
      >
        <PwaNotices
          online={online}
          {...install}
          {...serviceWorker}
          showIosGuide={false}
          canInstall={false}
        />
      </CrazyFlow>
    );
  }
  // Khung offline không có phiên: luôn hiện Hôm nay, không dựng màn Cài đặt.
  const inSettings = path === SECURITY_PATH && view.kind !== 'offline';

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
                  Chưa kết nối được máy chủ. App sẽ tự thử lại khi có mạng.
                </p>
                <Button variant="secondary" className="self-start" onClick={() => void refresh()}>
                  Thử lại
                </Button>
              </Card>
            ) : (
              <Card as="div">
                <p className="m-0 text-base text-ink-2">Xin chào, {view.me.user.displayName}.</p>
                <Button
                  href={PLAN_DATA_PATH}
                  variant="secondary"
                  onClick={(event) => {
                    onNavigationClick(event);
                    if (event.defaultPrevented) {
                      setAttemptId(crypto.randomUUID());
                      setSavedRace(undefined);
                      setCrazyRace(undefined);
                    }
                  }}
                >
                  Dữ liệu lập plan
                </Button>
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
