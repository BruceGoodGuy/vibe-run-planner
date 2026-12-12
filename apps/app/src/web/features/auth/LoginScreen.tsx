import { Button } from '@run-planner/ui';
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { authApi } from './api';
import { CobaltAlert, CobaltShell, PasskeyIcon } from './CobaltShell';

/** Đường dẫn màn `MRecovery`. */
export const RECOVERY_PATH = '/recovery';

const OFFLINE_ERROR = 'Cần kết nối mạng để đăng nhập bằng passkey.';

/** Màn `MLogin`: đăng nhập bằng passkey (Face ID). Không có đăng ký tài khoản. */
export function LoginScreen({
  onSignedIn,
  onUseRecoveryCode,
  children,
}: {
  onSignedIn: () => void;
  /** Mở màn `MRecovery`. */
  onUseRecoveryCode: (event: MouseEvent<HTMLAnchorElement>) => void;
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
      <a
        href={RECOVERY_PATH}
        onClick={onUseRecoveryCode}
        className="flex min-h-12 items-center justify-center text-[15px] font-semibold text-on-tint no-underline"
      >
        Dùng mã khôi phục
      </a>
      <p className="m-0 mt-2 text-center text-xs leading-normal text-on-cobalt">
        Thiết bị mới cần được thêm passkey từ một thiết bị đã đăng nhập.
      </p>
    </CobaltShell>
  );
}
