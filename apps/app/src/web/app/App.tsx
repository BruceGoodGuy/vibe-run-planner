import { PlanIdSchema, type PlanDetail, type ProfilePatch } from '@run-planner/contracts';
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
import {
  CrazyFlow,
  PLAN_CHECK_PATH,
  PlanCheckScreen,
  PlanImportScreen,
  PlansScreen,
  PlanWizardScreen,
  SavedPlanScreen,
  WorkoutEditScreen,
  crazyPaths,
  isCrazyPath,
  raceDistances,
  type WorkoutDraft,
} from '../features/plans';
import { ONBOARDING_PATH, OnboardingScreen, PlanDataScreen } from '../features/profile';
import { PLAN_DATA_PATH } from '../lib/plan-attempt';
import { PwaNotices, clearOfflineData, useInstall, useOnline, useServiceWorker } from '../pwa';

const SECURITY_PATH = '/settings/security';
/** Hẹn giờ hỏi lại máy chủ khi đang ở khung offline: 5 s, 15 s, rồi mỗi phút. */
const RETRY_DELAYS_MS = [5_000, 15_000, 60_000];
const tabs: ReadonlyArray<TabItem> = [
  { href: '/', label: 'Hôm nay', icon: <IconHome /> },
  { href: '/plans', label: 'Plan', icon: <IconCalendar /> },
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
  const location = () => ({ path: window.location.pathname, search: window.location.search });
  const [current, setCurrent] = useState(location);
  useEffect(() => {
    const onPop = () => setCurrent(location());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const navigate = useCallback((to: string, replace = false) => {
    if (replace) window.history.replaceState(null, '', to);
    else window.history.pushState(null, '', to);
    setCurrent(location());
    window.scrollTo(0, 0);
  }, []);
  return { ...current, navigate };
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
  const { path, search, navigate } = usePath();
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [attemptId, setAttemptId] = useState(() => crypto.randomUUID());
  const [checkFromData, setCheckFromData] = useState(false);
  const [savedRace, setSavedRace] =
    useState<Pick<NonNullable<ProfilePatch['race']>, 'date' | 'distanceM'>>();
  const [wizard, setWizard] = useState<{ name?: string; distance?: number; fromData?: boolean }>(
    {},
  );
  const [dataFromWizard, setDataFromWizard] = useState(false);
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
    if (!path.startsWith('/plans') && path !== ONBOARDING_PATH) navigate('/');
    void refresh();
  }, [navigate, path, refresh]);

  const signedOut = useCallback(() => {
    setAttemptId(crypto.randomUUID());
    setCheckFromData(false);
    setSavedRace(undefined);
    setCrazyRace(undefined);
    setCrazyDraft(undefined);
    setWizard({});
    setDataFromWizard(false);
    setEditing(undefined);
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
    const to = event.currentTarget.pathname + event.currentTarget.search;
    if (to !== path + search) navigate(to);
  }
  function startWizard(distance?: number, name?: string) {
    setWizard({ distance, name });
    setDataFromWizard(false);
    setCrazyRace(undefined);
    setAttemptId(crypto.randomUUID());
    navigate('/plans/new');
  }

  function startCrazy(
    race?: typeof savedRace,
    draft?: Extract<PlanDetail, { kind: 'crazy' }>,
    keepAttempt = false,
  ) {
    setSavedRace(race);
    setCrazyDraft(draft);
    setCrazyRace(undefined);
    setDataFromWizard(false);
    if (!keepAttempt) setAttemptId(crypto.randomUUID());
    navigate(crazyPaths.setup);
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
    const edited =
      !crazyRace && !dataFromWizard && editing?.attemptId === attemptId ? editing : undefined;
    return (
      <PlanDataScreen
        key={attemptId}
        attemptId={attemptId}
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
        onContinue={(race) => {
          if (crazyRace && race) {
            setSavedRace(race);
            navigate(crazyPaths.setup);
          } else if (dataFromWizard) {
            setDataFromWizard(false);
            setWizard((value) => ({ ...value, distance: race?.distanceM, fromData: true }));
            navigate('/plans/new');
          } else if (edited) {
            navigate(edited.path);
          } else {
            setCheckFromData(true);
            navigate(PLAN_CHECK_PATH);
          }
        }}
        backHref={
          crazyRace ? crazyPaths.setup : dataFromWizard ? '/plans/new' : (edited?.path ?? '/')
        }
        backLabel={
          crazyRace
            ? 'Crazy mode'
            : dataFromWizard
              ? 'Tạo plan'
              : edited
                ? 'Sửa bài tập'
                : 'Hôm nay'
        }
        onBackClick={onNavigationClick}
      />
    );
  }
  if (view.kind === 'signed-in' && path === PLAN_CHECK_PATH) {
    return (
      <PlanCheckScreen
        attemptId={checkFromData ? attemptId : undefined}
        onContinue={() => {
          setWizard({});
          setDataFromWizard(false);
          navigate('/plans/new');
        }}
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
        initialChoices={crazyDraft?.request}
        initialName={crazyDraft?.request.name}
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
  const planPath = /^\/plans\/([^/]+)(\/check)?$/.exec(path);
  const planId = PlanIdSchema.safeParse(planPath?.[1]).data;
  const editPath = /^\/plans\/([^/]+)\/workouts\/([^/]+)\/edit$/.exec(path);
  const editPlanId = PlanIdSchema.safeParse(editPath?.[1]).data;
  const editWorkoutId = PlanIdSchema.safeParse(editPath?.[2]).data;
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
      !!(editPlanId && editWorkoutId));

  return (
    <div className="app-shell flex min-h-[100dvh] flex-col">
      <div className="flex min-w-0 grow flex-col">
        {inSettings ? (
          <SecurityScreen onSignedOut={signedOut}>{notices}</SecurityScreen>
        ) : inPlans ? (
          path === '/plans' ? (
            <PlansScreen
              onLink={onNavigationClick}
              onNew={startWizard}
              onCrazy={() => startCrazy()}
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
              fromData={!!wizard.fromData}
              navigate={navigate}
              onLink={onNavigationClick}
              onCrazy={(race) => startCrazy(race, undefined, true)}
              onProfile={(name) => {
                setWizard((value) => ({ ...value, name }));
                setCrazyRace(undefined);
                setDataFromWizard(true);
                navigate(PLAN_DATA_PATH);
              }}
            />
          ) : editPlanId && editWorkoutId ? (
            <WorkoutEditScreen
              key={path}
              planId={editPlanId}
              workoutId={editWorkoutId}
              attemptId={resumed?.attemptId}
              initialDraft={resumed?.draft}
              navigate={(href) => {
                setEditing(undefined);
                navigate(href);
              }}
              onLink={onNavigationClick}
              onData={(draft) => {
                const id = crypto.randomUUID();
                setAttemptId(id);
                setEditing({ path, draft, attemptId: id });
                setCrazyRace(undefined);
                setDataFromWizard(false);
                navigate(PLAN_DATA_PATH);
              }}
            />
          ) : (
            planId && (
              <SavedPlanScreen
                key={path}
                id={planId}
                checking={!!planPath?.[2]}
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
                      setDataFromWizard(false);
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
        currentHref={inSettings ? SECURITY_PATH : inPlans ? '/plans' : '/'}
        onTabClick={onNavigationClick}
        className={inPlans ? 'app-tabs plan-tabs' : 'app-tabs'}
      />
    </div>
  );
}
