import { PROPOSALS_PATH, useProposalCount } from '../features/proposals';
import { ACTIVITY_PATH, HISTORY_PATH } from '../features/activity';
import { PlanIdSchema, type PlanDetail, type ProfilePatch } from '@run-planner/contracts';
import { Button, Card } from '@run-planner/ui';
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { LoginScreen, RECOVERY_PATH, authApi, type MeResponse } from '../features/auth';
import {
  CHECKIN_PATH,
  clearCheckinQueue,
  PendingCheckins,
  useCheckinQueue,
} from '../features/checkin';
import {
  PLAN_CHECK_PATH,
  crazyPaths,
  isCrazyPath,
  raceDistances,
  usePlanList,
  type WorkoutDraft,
} from '../features/plans';
import { TodayOverview } from '../features/insights';
import { ONBOARDING_PATH } from '../features/profile';
import { PLAN_DATA_PATH, currentPlanAttempt, endPlanAttempt } from '../lib/plan-attempt';
import { PwaNotices, clearOfflineData, useInstall, useOnline, useServiceWorker } from '../pwa';
import { AppShell, INSIGHTS_PATH, SECURITY_PATH } from './AppShell';
import {
  ActivityHistoryScreen,
  ActivityReviewScreen,
  CheckinScreen,
  CrazyFlow,
  InsightsScreen,
  OnboardingScreen,
  PlanCheckScreen,
  PlanDataScreen,
  PlanImportScreen,
  PlansScreen,
  PlanWizardScreen,
  ProposalsScreen,
  RecoveryScreen,
  RescheduleWeekScreen,
  SavedPlanScreen,
  SecurityScreen,
  SetupScreen,
  WorkoutEditScreen,
} from './lazy-screens';

/** Chỗ giữ khi màn đang tải chunk (T32). Thường chỉ chớp qua vì chunk đã nằm trong precache. */
function ScreenLoading() {
  return (
    <p role="status" className="m-0 px-4 py-6 text-base text-ink-2">
      Đang tải…
    </p>
  );
}

/** Hẹn giờ hỏi lại máy chủ khi đang ở khung offline: 5 s, 15 s, rồi mỗi phút. */
const RETRY_DELAYS_MS = [5_000, 15_000, 60_000];
/** Thời gian chờ tiêu đề của màn tải chậm (lazy) trước khi bỏ việc đưa focus. */
const HEADING_WAIT_MS = 10_000;

type View =
  | { readonly kind: 'loading' }
  | { readonly kind: 'signed-out' }
  /** Không gọi được máy chủ: hiện khung app (từ service worker) thay vì màn đăng nhập. */
  | { readonly kind: 'offline' }
  | { readonly kind: 'signed-in'; readonly me: MeResponse };

function canAnimateNavigation() {
  // WebKit for Windows exposes the API but its renderer can exit while taking a snapshot
  // after another tab closes. Safari on Apple platforms uses the native transition.
  const windowsWebKit =
    navigator.platform.startsWith('Win') &&
    /AppleWebKit/.test(navigator.userAgent) &&
    !/Chrome|Chromium/.test(navigator.userAgent);
  return (
    !windowsWebKit &&
    typeof document.startViewTransition === 'function' &&
    document.visibilityState === 'visible' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Đường dẫn hiện tại, đổi bằng `navigate` cho luồng đăng nhập và đăng xuất. */
function usePath() {
  const location = () => ({ path: window.location.pathname, search: window.location.search });
  const [current, setCurrent] = useState(location);
  const active = useRef<ViewTransition | undefined>(undefined);
  const resolveCommit = useRef<(() => void) | undefined>(undefined);
  const queued = useRef<(() => void)[]>([]);
  const navigation = useRef(0);
  const changePage = useCallback((prepare?: () => void) => {
    const next = location();
    const revision = ++navigation.current;
    if (prepare) queued.current.push(prepare);
    const update = () => {
      if (revision !== navigation.current) return;
      delete document.documentElement.dataset.routeTransition;
      // Keep form-state updates queued by rapid navigation, and mount only the latest screen.
      for (const effect of queued.current.splice(0)) effect();
      setCurrent(next);
    };
    if (active.current || !canAnimateNavigation()) {
      update();
      return;
    }
    // Capture the outgoing screen only. Controls on the new screen are interactive immediately.
    document.documentElement.dataset.routeTransition = '';
    const transition = document.startViewTransition(() => {
      if (revision !== navigation.current) return;
      return new Promise<void>((resolve) => {
        resolveCommit.current = resolve;
        update();
      });
    });
    active.current = transition;
    const clear = () => {
      if (active.current === transition) active.current = undefined;
    };
    void transition.finished.then(clear, clear);
  }, []);
  useEffect(() => {
    const onPop = () => changePage();
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.history.scrollRestoration = previousRestoration;
    };
  }, [changePage]);
  const previous = useRef(current);
  useLayoutEffect(() => {
    if (previous.current === current) return;
    previous.current = current;
    window.scrollTo(0, 0);
    const revision = navigation.current;
    let stopWaiting: (() => void) | undefined;
    const focusHeading = () => {
      // Login has a heading in each responsive column. Focus the one currently displayed.
      const heading = Array.from(document.querySelectorAll('main h1')).find(
        (element) => element.getClientRects().length > 0,
      );
      if (!(heading instanceof HTMLElement)) return false;
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      return true;
    };
    const focusPage = () => {
      if (navigation.current !== revision || focusHeading()) return;
      // A lazy screen shows its loading state first: focus its heading once it renders.
      const observer = new MutationObserver(() => {
        if (navigation.current !== revision || focusHeading()) stop();
      });
      const timer = window.setTimeout(() => stop(), HEADING_WAIT_MS);
      const stop = () => {
        observer.disconnect();
        window.clearTimeout(timer);
      };
      stopWaiting = stop;
      observer.observe(document.body, { childList: true, subtree: true });
    };
    const resolve = resolveCommit.current;
    if (!resolve) {
      focusPage();
      return () => stopWaiting?.();
    }
    resolveCommit.current = undefined;
    resolve();
    if (active.current) void active.current.ready.then(focusPage, focusPage);
    else focusPage();
    return () => stopWaiting?.();
  }, [current]);
  const navigate = useCallback(
    (to: string, replace = false, prepare?: () => void) => {
      if (replace) window.history.replaceState(null, '', to);
      else window.history.pushState(null, '', to);
      changePage(prepare);
    },
    [changePage],
  );
  return { ...current, navigate };
}

/** Cổng đăng nhập: chưa có phiên thì hiện màn đăng nhập (hoặc thiết lập ở `/setup`). */
export function App() {
  const { path, search, navigate } = usePath();
  const [view, setView] = useState<View>({ kind: 'loading' });
  const proposalCount = useProposalCount(view.kind === 'signed-in', path);
  const [attemptId, setAttemptId] = useState(() => currentPlanAttempt());
  const [checkFromData, setCheckFromData] = useState(false);
  const [savedRace, setSavedRace] =
    useState<Pick<NonNullable<ProfilePatch['race']>, 'date' | 'distanceM'>>();
  const [wizard, setWizard] = useState<{
    name?: string;
    distance?: number;
    resumeReview?: boolean;
  }>({});
  const [dataFromWizard, setDataFromWizard] = useState(false);
  const [dataFromSettings, setDataFromSettings] = useState(false);
  const [crazyDraft, setCrazyDraft] = useState<Extract<PlanDetail, { kind: 'crazy' }>>();
  const [crazyRace, setCrazyRace] =
    useState<Pick<NonNullable<ProfilePatch['race']>, 'date' | 'distanceM'>>();
  /** Bài đang sửa dở khi phải sang màn dữ liệu, gắn với đúng lượt bổ sung đó. */
  const [editing, setEditing] = useState<{
    path: string;
    draft: WorkoutDraft;
    attemptId: string;
  }>();
  const online = useOnline();
  const queued = useCheckinQueue(online, view.kind === 'signed-in' ? view.me.user.id : undefined);
  const install = useInstall();
  const serviceWorker = useServiceWorker();
  const refreshRevision = useRef(0);
  const planList = usePlanList(
    view.kind === 'signed-in' ? view.me.user : undefined,
    path === '/plans',
  );
  const clearPlanList = planList.clear;

  const refresh = useCallback(() => {
    const revision = ++refreshRevision.current;
    return authApi.me().then(async (me) => {
      if (revision !== refreshRevision.current) return;
      if (me.ok) setView({ kind: 'signed-in', me: me.value });
      else if (me.error.code === 'network') setView({ kind: 'offline' });
      else {
        // Phiên hết hạn hoặc bị thu hồi từ máy khác: bỏ dữ liệu đã lưu cho offline.
        clearPlanList();
        if (me.error.status === 401 || me.error.status === 403) {
          // Đăng nhập lại là lượt lập plan mới: hỏi lại đau và chấn thương (T71).
          endPlanAttempt();
          await Promise.all([clearOfflineData(), clearCheckinQueue()]);
        }
        if (revision === refreshRevision.current) setView({ kind: 'signed-out' });
      }
    });
  }, [clearPlanList]);

  useEffect(() => {
    void refresh();
    return () => {
      refreshRevision.current += 1;
    };
  }, [refresh]);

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
    if (
      !path.startsWith('/plans') &&
      path !== ONBOARDING_PATH &&
      !CHECKIN_PATH.test(path) &&
      !ACTIVITY_PATH.test(path) &&
      path !== HISTORY_PATH
    )
      navigate('/');
    void refresh();
  }, [navigate, path, refresh]);

  const signedOut = useCallback(() => {
    refreshRevision.current += 1;
    clearPlanList();
    endPlanAttempt();
    navigate('/', false, () => {
      setAttemptId(currentPlanAttempt());
      setCheckFromData(false);
      setSavedRace(undefined);
      setCrazyRace(undefined);
      setCrazyDraft(undefined);
      setWizard({});
      setDataFromWizard(false);
      setDataFromSettings(false);
      setEditing(undefined);
      setView({ kind: 'signed-out' });
    });
    void clearOfflineData();
    void clearCheckinQueue();
  }, [clearPlanList, navigate]);

  function onNavigationClick(event: MouseEvent<HTMLAnchorElement>, prepare?: () => void) {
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
    const to = event.currentTarget.pathname + event.currentTarget.search;
    if (to !== path + search) navigate(to, false, prepare);
  }
  function openPlanData(event: MouseEvent<HTMLAnchorElement>) {
    onNavigationClick(event, () => {
      setAttemptId(currentPlanAttempt());
      setSavedRace(undefined);
      setCrazyRace(undefined);
      setDataFromWizard(false);
      setDataFromSettings(path === SECURITY_PATH);
    });
  }
  function startWizard(distance?: number, name?: string) {
    navigate('/plans/new', false, () => {
      setWizard({ distance, name });
      setDataFromWizard(false);
      setCrazyRace(undefined);
      setAttemptId(currentPlanAttempt());
    });
  }

  function startCrazy(
    race?: typeof savedRace,
    draft?: Extract<PlanDetail, { kind: 'crazy' }>,
    keepAttempt = false,
  ) {
    navigate(crazyPaths.setup, false, () => {
      setSavedRace(race);
      setCrazyDraft(draft);
      setCrazyRace(undefined);
      setDataFromWizard(false);
      if (!keepAttempt) setAttemptId(currentPlanAttempt());
    });
  }
  if (view.kind === 'loading') return <main aria-busy="true" />;
  const notices = <PwaNotices online={online} queued={queued} {...install} {...serviceWorker} />;
  if (view.kind === 'signed-out') {
    if (path === '/setup')
      return (
        <Suspense fallback={<ScreenLoading />}>
          <SetupScreen
            onSignedIn={() => {
              navigate(ONBOARDING_PATH, true);
              void refresh();
            }}
          />
        </Suspense>
      );
    if (path === RECOVERY_PATH) {
      return (
        <Suspense fallback={<ScreenLoading />}>
          <RecoveryScreen onBack={() => navigate('/')} onSignedIn={signedIn} />
        </Suspense>
      );
    }
    return (
      <LoginScreen onSignedIn={signedIn} onUseRecoveryCode={onNavigationClick}>
        {notices}
      </LoginScreen>
    );
  }
  const displayName = view.kind === 'signed-in' ? view.me.user.displayName : undefined;
  function renderShell(children: ReactNode, currentHref: string, desktopOnly = false) {
    return (
      <AppShell
        currentHref={currentHref}
        displayName={displayName}
        activePlan={view.kind === 'signed-in' ? planList.activeForSidebar : undefined}
        desktopOnly={desktopOnly}
        proposalCount={proposalCount}
        onNavigate={onNavigationClick}
      >
        <Suspense fallback={<ScreenLoading />}>{children}</Suspense>
      </AppShell>
    );
  }
  if (view.kind === 'signed-in' && path === HISTORY_PATH) {
    return renderShell(
      <ActivityHistoryScreen
        onLink={onNavigationClick}
        backHref={INSIGHTS_PATH}
        backLabel="Chỉ số"
      />,
      INSIGHTS_PATH,
      true,
    );
  }
  const reviewId = ACTIVITY_PATH.exec(path)?.[1];
  if (view.kind === 'signed-in' && reviewId) {
    let activityId = reviewId;
    try {
      activityId = decodeURIComponent(reviewId);
    } catch {
      // Giữ nguyên chuỗi lỗi mã hoá: máy chủ trả 404.
    }
    return renderShell(
      <ActivityReviewScreen key={path} activityId={activityId} onLink={onNavigationClick} />,
      '/',
      true,
    );
  }
  const checkinId = CHECKIN_PATH.exec(path)?.[1];
  if (view.kind === 'signed-in' && checkinId) {
    let activityId = checkinId;
    try {
      activityId = decodeURIComponent(checkinId);
    } catch {
      // Giữ nguyên chuỗi lỗi mã hoá: máy chủ trả 404.
    }
    return renderShell(
      <CheckinScreen
        key={path}
        userId={view.me.user.id}
        activityId={activityId}
        navigate={(href) => navigate(href)}
        onLink={onNavigationClick}
      />,
      '/',
      true,
    );
  }
  if (view.kind === 'signed-in' && path === ONBOARDING_PATH) {
    return renderShell(<OnboardingScreen attemptId={attemptId} navigate={navigate} />, '', true);
  }
  if (view.kind === 'signed-in' && path === PLAN_DATA_PATH) {
    const edited =
      !crazyRace && !dataFromWizard && editing?.attemptId === attemptId ? editing : undefined;
    const back = crazyRace
      ? { href: crazyPaths.setup, label: 'Crazy mode' }
      : dataFromWizard
        ? { href: '/plans/new', label: 'Tạo plan' }
        : edited
          ? { href: edited.path, label: 'Sửa bài tập' }
          : dataFromSettings
            ? { href: SECURITY_PATH, label: 'Cài đặt' }
            : { href: '/', label: 'Hôm nay' };
    return renderShell(
      <PlanDataScreen
        key={attemptId}
        attemptId={attemptId}
        proposedRace={crazyRace}
        onSaveRace={(race) => {
          setSavedRace(race);
          if (dataFromWizard) setWizard((value) => ({ ...value, distance: race.distanceM }));
          if (crazyRace) {
            setCrazyRace(
              raceDistances.some(({ value }) => Number(value) === race.distanceM)
                ? race
                : undefined,
            );
          }
        }}
        onContinue={(race) => {
          if (crazyRace && race) {
            navigate(crazyPaths.setup, false, () => setSavedRace(race));
          } else if (dataFromWizard) {
            navigate('/plans/new', false, () => {
              setDataFromWizard(false);
              setWizard((value) => ({ ...value, distance: race?.distanceM ?? value.distance }));
            });
          } else if (edited) {
            navigate(edited.path);
          } else {
            navigate(PLAN_CHECK_PATH, false, () => setCheckFromData(true));
          }
        }}
        backHref={back.href}
        backLabel={back.label}
        onBackClick={onNavigationClick}
      />,
      back.href === SECURITY_PATH ? SECURITY_PATH : back.href === '/' ? '/' : '/plans',
      true,
    );
  }
  if (view.kind === 'signed-in' && path === PLAN_CHECK_PATH) {
    return renderShell(
      <PlanCheckScreen
        attemptId={checkFromData ? attemptId : undefined}
        onContinue={() => {
          navigate('/plans/new', false, () => {
            setWizard({});
            setDataFromWizard(false);
          });
        }}
        backToData={checkFromData ? () => navigate(PLAN_DATA_PATH) : undefined}
      >
        <PwaNotices
          online={online}
          queued={queued}
          {...install}
          {...serviceWorker}
          showIosGuide={false}
          canInstall={false}
        />
      </PlanCheckScreen>,
      checkFromData ? (dataFromSettings ? SECURITY_PATH : '/') : '/plans',
      true,
    );
  }
  if (view.kind === 'signed-in' && isCrazyPath(path)) {
    return renderShell(
      <CrazyFlow
        path={path}
        navigate={navigate}
        onBackClick={onNavigationClick}
        attemptId={attemptId}
        savedRace={savedRace}
        initialChoices={crazyDraft?.request}
        initialName={crazyDraft?.request.name}
        onCompleteProfile={(race) => {
          navigate(PLAN_DATA_PATH, false, () => setCrazyRace(race));
        }}
      >
        <PwaNotices
          online={online}
          queued={queued}
          {...install}
          {...serviceWorker}
          showIosGuide={false}
          canInstall={false}
        />
      </CrazyFlow>,
      '/plans',
      true,
    );
  }
  // Khung offline không có phiên: luôn hiện Hôm nay, không dựng màn Cài đặt.
  const inSettings = path === SECURITY_PATH && view.kind !== 'offline';
  const planPath = /^\/plans\/([^/]+)(\/check)?$/.exec(path);
  const planId = PlanIdSchema.safeParse(planPath?.[1]).data;
  const editPath = /^\/plans\/([^/]+)\/workouts\/([^/]+)\/edit$/.exec(path);
  const editPlanId = PlanIdSchema.safeParse(editPath?.[1]).data;
  const editWorkoutId = PlanIdSchema.safeParse(editPath?.[2]).data;
  const weekPath = /^\/plans\/([^/]+)\/weeks\/(\d{4}-\d{2}-\d{2})\/edit$/.exec(path);
  const weekPlanId = PlanIdSchema.safeParse(weekPath?.[1]).data;
  const weekStart = weekPath?.[2];
  const resumed = editing?.path === path ? editing : undefined;
  const importDraftId =
    path === '/plans/import'
      ? PlanIdSchema.safeParse(new URLSearchParams(search).get('draft')).data
      : undefined;
  const inPlans =
    view.kind === 'signed-in' &&
    (path === '/plans' ||
      path === '/plans/new' ||
      path === '/plans/import' ||
      !!planId ||
      !!(editPlanId && editWorkoutId) ||
      !!(weekPlanId && weekStart));

  if (view.kind === 'signed-in' && path === PROPOSALS_PATH)
    return renderShell(<ProposalsScreen />, PROPOSALS_PATH);
  const inInsights = view.kind === 'signed-in' && path === INSIGHTS_PATH;

  return renderShell(
    inInsights ? (
      <InsightsScreen onPlanData={openPlanData} onHistory={onNavigationClick} />
    ) : inSettings ? (
      <SecurityScreen onSignedOut={signedOut} onOpenPlanData={openPlanData}>
        {notices}
      </SecurityScreen>
    ) : inPlans ? (
      path === '/plans' ? (
        <PlansScreen
          onLink={onNavigationClick}
          onNew={startWizard}
          onCrazy={() => startCrazy()}
          list={planList}
        />
      ) : path === '/plans/import' ? (
        <PlanImportScreen
          key={importDraftId ?? 'new'}
          attemptId={attemptId}
          draftId={importDraftId}
          navigate={navigate}
          onLink={onNavigationClick}
          onWizard={() => startWizard()}
          onCrazy={(race) => startCrazy(race, undefined, true)}
        />
      ) : path === '/plans/new' ? (
        <PlanWizardScreen
          key={attemptId}
          attemptId={attemptId}
          initialName={wizard.name}
          initialDistance={wizard.distance}
          resumeReview={!!wizard.resumeReview}
          navigate={navigate}
          onLink={onNavigationClick}
          onCrazy={(race) => startCrazy(race, undefined, true)}
          onProfile={(name, distance) => {
            navigate(PLAN_DATA_PATH, false, () => {
              setWizard({ name, distance, resumeReview: true });
              setCrazyRace(undefined);
              setDataFromWizard(true);
            });
          }}
        />
      ) : weekPlanId && weekStart ? (
        <RescheduleWeekScreen
          key={path}
          planId={weekPlanId}
          weekStart={weekStart}
          navigate={(href) => navigate(href)}
          onLink={onNavigationClick}
        />
      ) : editPlanId && editWorkoutId ? (
        <WorkoutEditScreen
          key={path}
          planId={editPlanId}
          workoutId={editWorkoutId}
          attemptId={resumed?.attemptId}
          initialDraft={resumed?.draft}
          navigate={(href) => {
            navigate(href, false, () => setEditing(undefined));
          }}
          onLink={onNavigationClick}
          onData={(draft) => {
            const id = currentPlanAttempt();
            navigate(PLAN_DATA_PATH, false, () => {
              setAttemptId(id);
              setEditing({ path, draft, attemptId: id });
              setCrazyRace(undefined);
              setDataFromWizard(false);
            });
          }}
        />
      ) : (
        planId && (
          <SavedPlanScreen
            key={path}
            id={planId}
            checking={!!planPath?.[2]}
            onActivated={planList.activated}
            onDeleted={clearPlanList}
            navigate={navigate}
            onLink={onNavigationClick}
            onReview={(draft) => {
              if (draft.kind === 'crazy') startCrazy(draft.plan.race, draft);
              else if (draft.kind === 'import') navigate(`/plans/import?draft=${draft.id}`);
              else startWizard(undefined, draft.request.name);
            }}
          />
        )
      )
    ) : (
      <main className="mx-auto box-border flex w-full max-w-[430px] flex-col gap-4 px-4 pt-[max(20px,env(safe-area-inset-top))] pb-6 min-[900px]:max-w-[1192px] min-[900px]:px-10 min-[900px]:pt-8">
        <h1 className="m-0 text-large-title font-bold">Hôm nay</h1>
        {notices}
        {view.kind === 'offline' ? (
          <Card as="div" className="max-w-[720px]">
            <p className="m-0 text-base text-ink-2">
              Chưa kết nối được máy chủ. App sẽ tự thử lại khi có mạng.
            </p>
            <Button variant="secondary" className="self-start" onClick={() => void refresh()}>
              Thử lại
            </Button>
          </Card>
        ) : (
          <>
            <TodayOverview onLink={onNavigationClick} />
            <PendingCheckins onLink={onNavigationClick} />
            <Card as="div" className="max-w-[720px]">
              <p className="m-0 text-base text-ink-2">Xin chào, {view.me.user.displayName}.</p>
              <Button href={PLAN_DATA_PATH} variant="secondary" onClick={openPlanData}>
                Dữ liệu lập plan
              </Button>
              <Button href={SECURITY_PATH} variant="secondary" onClick={onNavigationClick}>
                Cài đặt bảo mật
              </Button>
            </Card>
          </>
        )}
      </main>
    ),
    inInsights ? INSIGHTS_PATH : inSettings ? SECURITY_PATH : inPlans ? '/plans' : '/',
    inPlans && path !== '/plans',
  );
}
