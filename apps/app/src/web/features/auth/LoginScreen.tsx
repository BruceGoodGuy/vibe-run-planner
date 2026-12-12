import { Button, IconKey } from '@run-planner/ui';
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { authApi } from './api';
import { AuthAlert, AuthShell } from './AuthShell';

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
    <AuthShell login>
      <div className="auth-login-heading">
        <h1 className="m-0 text-title-1 font-bold">Đăng nhập</h1>
        <p className="text-body text-ink-2">
          Không cần mật khẩu. Dùng Face ID, Touch ID hoặc khoá màn hình của máy.
        </p>
      </div>
      {children}
      {error && <AuthAlert>{error}</AuthAlert>}
      <Button
        fullWidth
        className="auth-passkey-button"
        icon={<IconKey size={20} />}
        onClick={() => void signIn()}
        disabled={busy}
        aria-busy={busy}
      >
        Đăng nhập bằng passkey
      </Button>
      <div className="auth-divider" aria-hidden="true">
        hoặc
      </div>
      <Button
        href={RECOVERY_PATH}
        onClick={onUseRecoveryCode}
        variant="secondary"
        fullWidth
        className="auth-recovery-link"
      >
        Dùng mã khôi phục
      </Button>
      <p className="auth-passkey-methods">Face ID, Touch ID hoặc khoá bảo mật</p>
      <p className="auth-device-note">
        Thiết bị mới cần được thêm passkey từ một thiết bị đã đăng nhập.
      </p>
    </AuthShell>
  );
}
