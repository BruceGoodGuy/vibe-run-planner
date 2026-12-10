import { Button } from '@run-planner/ui';
import { useEffect, useState, type ReactNode } from 'react';
import { authApi } from './api';
import { CobaltAlert, CobaltShell, PasskeyIcon } from './CobaltShell';

const OFFLINE_ERROR = 'Cần kết nối mạng để đăng nhập bằng passkey.';

/** Màn `MLogin`: đăng nhập bằng passkey (Face ID). Không có đăng ký tài khoản. */
export function LoginScreen({
  onSignedIn,
  children,
}: {
  onSignedIn: () => void;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const clearOfflineError = () =>
      setError((previous) => (previous === OFFLINE_ERROR ? null : previous));
    window.addEventListener('online', clearOfflineError);
    return () => window.removeEventListener('online', clearOfflineError);
  }, []);

  async function signIn() {
    if (!navigator.onLine) {
      setError(OFFLINE_ERROR);
      return;
    }
    setBusy(true);
    setError(null);
    const res = await authApi.signIn();
    setBusy(false);
    if (res.ok) onSignedIn();
    else setError(res.error.message);
  }

  return (
    <CobaltShell title="Run Planner" lead="App riêng của Penn. Không có đăng ký tài khoản.">
      {children}
      {error && <CobaltAlert>{error}</CobaltAlert>}
      <Button
        variant="inverse"
        fullWidth
        // Màn mẫu MLogin: nút chính cao 56 px, chữ 17 px.
        className="min-h-14! text-[17px]!"
        icon={<PasskeyIcon />}
        onClick={() => void signIn()}
        disabled={busy}
        aria-busy={busy}
      >
        Đăng nhập bằng passkey
      </Button>
      <p className="m-0 text-center text-sm text-on-cobalt">Face ID, Touch ID hoặc khoá bảo mật</p>
      <p className="m-0 mt-2 text-center text-xs leading-normal text-on-cobalt">
        Thiết bị mới cần được thêm passkey từ một thiết bị đã đăng nhập.
      </p>
    </CobaltShell>
  );
}
