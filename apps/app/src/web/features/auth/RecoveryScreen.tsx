import { Button, IconChevronLeft, IconInfo, IconKey, StickyActionBar } from '@run-planner/ui';
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { authApi } from './api';
import { AuthAlert, AuthStage } from './AuthShell';
import { Turnstile } from './Turnstile';

/** Khớp `TURNSTILE_ACTION` của Worker (Siteverify trả về để so). */
const TURNSTILE_ACTION = 'recovery';

function RecoveryShell({
  title,
  lead,
  onBack,
  children,
}: {
  title: string;
  lead: ReactNode;
  onBack?: () => void;
  children: ReactNode;
}) {
  return (
    <main className="auth-split auth-recovery">
      <AuthStage />
      <div className="auth-panel">
        <div className="auth-card">
          {onBack && (
            <header className="auth-recovery-header">
              <a
                href="/"
                className="inline-flex min-h-11 items-center gap-1 no-underline"
                onClick={(event) => {
                  if (
                    event.defaultPrevented ||
                    event.button !== 0 ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  onBack();
                }}
              >
                <IconChevronLeft size={18} />
                Đăng nhập
              </a>
            </header>
          )}
          <div className="auth-recovery-intro">
            <h1 className="m-0 text-title-1 font-bold">{title}</h1>
            <p className="m-0 text-callout text-ink-2">{lead}</p>
          </div>
          {children}
        </div>
      </div>
    </main>
  );
}

const NOT_CONFIGURED = 'Đăng nhập bằng mã khôi phục đang tắt. Dùng passkey trên thiết bị khác.';

function CodeStep({
  onBack,
  onAccepted,
  initialError,
}: {
  onBack: () => void;
  onAccepted: () => void;
  initialError: string | null;
}) {
  const codeId = useId();
  const [siteKey, setSiteKey] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  useEffect(() => {
    let live = true;
    void authApi.recoveryConfig().then((res) => {
      if (!live) return;
      if (res.ok) setSiteKey(res.value);
      else setError(res.error.status === 503 ? NOT_CONFIGURED : res.error.message);
    });
    return () => {
      live = false;
    };
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!navigator.onLine) {
      setError('Cần kết nối mạng để đăng nhập bằng mã.');
      return;
    }
    if (token === null) {
      setError('Chờ ô xác minh hoàn tất rồi thử lại.');
      return;
    }
    setBusy(true);
    setError(null);
    const code = new FormData(e.currentTarget).get('code');
    const res = await authApi.recover(typeof code === 'string' ? code : '', token);
    setBusy(false);
    if (res.ok) {
      onAccepted();
      return;
    }
    // Token Turnstile chỉ dùng một lần: lấy token mới cho lần thử sau.
    setResetKey((k) => k + 1);
    setError(res.error.code === 'invalid_body' ? 'Nhập mã khôi phục.' : res.error.message);
  }

  return (
    <RecoveryShell
      title="Mã khôi phục"
      lead="Dùng khi mất điện thoại. Mỗi mã chỉ dùng được một lần."
      onBack={onBack}
    >
      <form className="auth-recovery-form" onSubmit={(e) => void submit(e)} noValidate>
        <div className="auth-recovery-fields">
          <div className="flex flex-col gap-2">
            <label htmlFor={codeId} className="text-sm font-semibold">
              Mã gồm 44 ký tự
            </label>
            {/* Hai dòng để thấy trọn mã dán từ trình quản lý mật khẩu (dài hơn màn mẫu). */}
            <textarea
              id={codeId}
              name="code"
              rows={2}
              required
              maxLength={128}
              autoComplete="one-time-code"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="XXXX-XXXX-XXXX-…"
              className="box-border min-h-14 w-full resize-none rounded-[14px] border border-input-border bg-card px-4 py-3 font-mono text-callout text-ink placeholder:text-ink-2"
            />
          </div>
          {siteKey && (
            <Turnstile
              siteKey={siteKey}
              action={TURNSTILE_ACTION}
              resetKey={resetKey}
              onToken={setToken}
              onLoadError={() => setError('Không tải được ô xác minh. Kiểm tra mạng rồi thử lại.')}
            />
          )}
          {error && <AuthAlert>{error}</AuthAlert>}
          <div className="auth-recovery-warning">
            <IconInfo size={20} />
            <div className="flex flex-col gap-1">
              <p className="m-0 text-subhead font-medium">
                Sai 5 lần liên tiếp sẽ khoá đăng nhập bằng mã trong 15 phút.
              </p>
              <p className="m-0 text-footnote text-ink">
                Mỗi lần dùng mã, app gửi email báo cho Penn.
              </p>
            </div>
          </div>
        </div>
        <StickyActionBar className="auth-recovery-actions">
          <Button type="submit" fullWidth disabled={busy || siteKey === null} aria-busy={busy}>
            Đăng nhập
          </Button>
        </StickyActionBar>
      </form>
    </RecoveryShell>
  );
}

function PasskeyStep({ onDone, onExpired }: { onDone: () => void; onExpired: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    const res = await authApi.recoveryPasskey();
    setBusy(false);
    if (res.ok) onDone();
    else if (res.error.code === 'recovery_expired') onExpired();
    else setError(res.error.message);
  }

  return (
    <RecoveryShell
      title="Thêm passkey"
      lead="Mã đã được chấp nhận. Tạo passkey cho thiết bị này trong 5 phút để hoàn tất đăng nhập."
    >
      <div className="auth-recovery-fields">
        {error && <AuthAlert>{error}</AuthAlert>}
        <p className="m-0 text-footnote text-ink-2">
          Mã vừa dùng đã hết hiệu lực. Còn ít mã thì tạo bộ mới trong Cài đặt.
        </p>
      </div>
      <StickyActionBar className="auth-recovery-actions">
        <Button
          fullWidth
          icon={<IconKey size={20} />}
          onClick={() => void create()}
          disabled={busy}
          aria-busy={busy}
        >
          Tạo passkey
        </Button>
        <p className="m-0 text-center text-footnote text-ink-2">
          Face ID, Touch ID hoặc khoá bảo mật
        </p>
      </StickyActionBar>
    </RecoveryShell>
  );
}

/** Màn `MRecovery`: nhập mã + Turnstile, rồi bắt buộc tạo passkey mới trong phiên khôi phục. */
export function RecoveryScreen({
  onBack,
  onSignedIn,
}: {
  onBack: () => void;
  onSignedIn: () => void;
}) {
  const [step, setStep] = useState<'code' | 'passkey' | 'expired'>('code');
  if (step === 'passkey') {
    return <PasskeyStep onDone={onSignedIn} onExpired={() => setStep('expired')} />;
  }
  return (
    <CodeStep
      onBack={onBack}
      onAccepted={() => setStep('passkey')}
      initialError={
        step === 'expired' ? 'Phiên khôi phục đã hết hạn. Đăng nhập lại bằng một mã khác.' : null
      }
    />
  );
}
