import { Button } from '@run-planner/ui';
import { useCallback, useEffect, useState } from 'react';
import {
  LoginScreen,
  SecurityScreen,
  SetupScreen,
  authApi,
  type MeResponse,
} from '../features/auth';

type View =
  | { readonly kind: 'loading' }
  | { readonly kind: 'signed-out' }
  | { readonly kind: 'signed-in'; readonly me: MeResponse };

/** Đường dẫn hiện tại, đổi bằng `navigate` (chưa có router: T03). */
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
  return me.ok ? { kind: 'signed-in', me: me.value } : { kind: 'signed-out' };
}

/** Cổng đăng nhập: chưa có phiên thì hiện màn đăng nhập (hoặc thiết lập ở `/setup`). */
export function App() {
  const { path, navigate } = usePath();
  const [view, setView] = useState<View>({ kind: 'loading' });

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

  const signedIn = useCallback(() => {
    navigate('/');
    void refresh();
  }, [navigate, refresh]);

  const signedOut = useCallback(() => {
    navigate('/');
    setView({ kind: 'signed-out' });
  }, [navigate]);

  if (view.kind === 'loading') return <main aria-busy="true" />;
  if (view.kind === 'signed-out') {
    return path === '/setup' ? (
      <SetupScreen onSignedIn={signedIn} />
    ) : (
      <LoginScreen onSignedIn={signedIn} />
    );
  }
  if (path === '/settings/security') return <SecurityScreen onSignedOut={signedOut} />;

  return (
    <main className="mx-auto box-border flex w-full max-w-[430px] flex-col gap-4 px-5 pt-[max(20px,env(safe-area-inset-top))]">
      <h1 className="m-0 text-[28px] font-bold">Run Planner</h1>
      <p className="m-0 text-base text-ink-2">Xin chào, {view.me.user.displayName}.</p>
      <Button
        href="/settings/security"
        variant="secondary"
        onClick={(e) => {
          e.preventDefault();
          navigate('/settings/security');
        }}
      >
        Cài đặt bảo mật
      </Button>
    </main>
  );
}
