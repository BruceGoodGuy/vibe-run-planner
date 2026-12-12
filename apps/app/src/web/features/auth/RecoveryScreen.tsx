import { Button } from '@run-planner/ui';
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { authApi } from './api';
import { CobaltAlert, PasskeyIcon } from './CobaltShell';
import { Turnstile } from './Turnstile';

/** Khớp `TURNSTILE_ACTION` của Worker (Siteverify trả về để so). */
const TURNSTILE_ACTION = 'recovery';

/** Khung cobalt của màn mẫu MRecovery: nút quay lại ở trên, tiêu đề 28 px, ghi chú dồn xuống đáy. */
function RecoveryShell({
  title,
  lead,
  onBack,
  children,
  footer,
}: {
  title: string;
  lead: ReactNode;
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="on-cobalt min-h-[100dvh] bg-cobalt text-on-tint">
      <main className="mx-auto box-border flex min-h-[100dvh] w-full max-w-[430px] flex-col gap-6 px-6 pt-[max(16px,env(safe-area-inset-top))] pb-[max(40px,env(safe-area-inset-bottom))]">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-12 cursor-pointer items-center self-start border-0 bg-transparent p-0 text-[15px] font-semibold text-on-tint"
          >
            <span aria-hidden="true">← </span>Quay lại
          </button>
        )}
        <div className="flex flex-col gap-2.5">
          <h1 className="m-0 text-[28px] font-bold">{title}</h1>
          <p className="m-0 text-base leading-normal text-on-cobalt">{lead}</p>
        </div>
        {children}
        {footer && (
          <p className="m-0 mt-auto text-[13px] leading-relaxed text-on-cobalt">{footer}</p>
        )}
      </main>
    </div>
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
  const [code, setCode] = useState('');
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

  async function submit(e: FormEvent) {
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
    const res = await authApi.recover(code, token);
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
      lead="Dùng khi mất điện thoại. Mỗi mã chỉ dùng được một lần. Sau khi vào, hãy thêm passkey cho thiết bị mới."
      onBack={onBack}
      footer="Sai 5 lần liên tiếp sẽ khoá đăng nhập bằng mã trong 15 phút. Mỗi lần dùng mã, app gửi email báo cho Penn."
    >
      <form className="flex flex-col gap-6" onSubmit={(e) => void submit(e)} noValidate>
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
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="box-border min-h-14 w-full resize-none rounded-[14px] border border-on-cobalt-line bg-on-cobalt-surface px-4 py-3 font-mono text-lg leading-snug text-on-tint placeholder:text-on-cobalt"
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
        {error && <CobaltAlert>{error}</CobaltAlert>}
        <Button
          type="submit"
          variant="inverse"
          fullWidth
          className="min-h-14! text-[17px]!"
          disabled={busy || siteKey === null}
          aria-busy={busy}
        >
          Đăng nhập
        </Button>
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
      footer="Mã vừa dùng đã hết hiệu lực. Còn ít mã thì tạo bộ mới trong Cài đặt."
    >
      <div className="flex flex-col gap-3.5">
        {error && <CobaltAlert>{error}</CobaltAlert>}
        <Button
          variant="inverse"
          fullWidth
          className="min-h-14! text-[17px]!"
          icon={<PasskeyIcon />}
          onClick={() => void create()}
          disabled={busy}
          aria-busy={busy}
        >
          Tạo passkey
        </Button>
        <p className="m-0 text-center text-sm text-on-cobalt">
          Face ID, Touch ID hoặc khoá bảo mật
        </p>
      </div>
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
