import { Button, Card, Field } from '@run-planner/ui';
import { useState, type FormEvent } from 'react';
import { authApi } from './api';
import { CobaltShell, PasskeyIcon } from './CobaltShell';

/**
 * Thiết lập lần đầu (chưa có màn mẫu; dựa trên `MLogin`): tạo passkey đầu tiên bằng `SETUP_TOKEN`.
 * Chỉ làm được khi app chưa có người dùng nào.
 */
export function SetupScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const [displayName, setDisplayName] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lỗi thuộc về mã thiết lập thì gắn vào ô đó (aria-invalid, viền đỏ); lỗi khác hiện chung.
  const [tokenError, setTokenError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const tokenInput = e.currentTarget.querySelector<HTMLInputElement>('input[name="setupToken"]');
    setBusy(true);
    setError(null);
    setTokenError(null);
    const res = await authApi.setup(token.trim(), displayName.trim());
    setBusy(false);
    if (res.ok) onSignedIn();
    else if (res.error.code === 'setup_token_invalid') {
      setTokenError(res.error.message);
      // Đưa focus về ô lỗi để trình đọc màn hình đọc nhãn, aria-invalid và lời báo lỗi.
      tokenInput?.focus();
    } else
      setError(
        res.error.code === 'invalid_body' ? 'Kiểm tra lại tên và mã thiết lập.' : res.error.message,
      );
  }

  return (
    <CobaltShell
      title="Thiết lập"
      lead="Tạo passkey đầu tiên bằng mã thiết lập. Chỉ làm được một lần, khi app chưa có tài khoản."
    >
      {/* Card trắng trong `.on-cobalt`: viền focus trả về cobalt, không thì trắng trên nền trắng. */}
      <Card as="div" className="text-ink [&_:focus-visible]:outline-cobalt">
        <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
          <Field
            label="Tên hiển thị"
            name="displayName"
            autoComplete="name"
            required
            maxLength={60}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <Field
            label="Mã thiết lập"
            name="setupToken"
            type="password"
            autoComplete="off"
            required
            minLength={32}
            hint="Giá trị SETUP_TOKEN đã đặt cho app."
            error={tokenError}
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
          {error && (
            <p role="alert" className="m-0 text-sm font-semibold text-err">
              {error}
            </p>
          )}
          <Button type="submit" fullWidth icon={<PasskeyIcon />} disabled={busy} aria-busy={busy}>
            Tạo passkey
          </Button>
        </form>
      </Card>
    </CobaltShell>
  );
}
