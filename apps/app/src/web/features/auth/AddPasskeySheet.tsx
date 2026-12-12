import { Button, IconInfo, IconKey, IconShield, ListGroup, ListRow, Sheet } from '@run-planner/ui';
import { useRef, useState } from 'react';
import { authApi } from './api';

export function AddPasskeySheet({
  disabled,
  onAdded,
  onUnauthorized,
}: {
  disabled: boolean;
  onAdded: () => void;
  onUnauthorized: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const adding = useRef(false);

  async function add() {
    if (adding.current) return;
    adding.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await authApi.addPasskey();
      if (result.ok) {
        setOpen(false);
        onAdded();
      } else if (result.error.status === 401) {
        onUnauthorized();
      } else {
        setError(result.error.message);
      }
    } finally {
      adding.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <ListRow
        icon={<IconKey size={18} />}
        title={<span className="font-semibold text-cobalt">+ Thêm passkey cho thiết bị khác</span>}
        disabled={disabled}
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      />
      <Sheet
        title="Thêm passkey"
        open={open}
        onOpenChange={(next) => {
          if (!adding.current) setOpen(next);
        }}
        footer={
          <Button fullWidth aria-busy={busy} aria-disabled={busy} onClick={() => void add()}>
            {busy ? 'Đang thêm…' : 'Thêm passkey'}
          </Button>
        }
      >
        <p className="m-0 mb-4 text-body">
          Passkey giúp đăng nhập bằng Face ID, vân tay hoặc khoá màn hình.
        </p>
        <ListGroup>
          <ListRow
            icon={<IconInfo size={18} />}
            title="Mở hộp thoại của thiết bị"
            description="Bấm Thêm passkey, rồi xác minh bằng passkey bạn đang dùng."
          />
          <ListRow
            icon={<IconKey size={18} />}
            title="Chọn thiết bị khác"
            description="Trong hộp thoại tạo passkey, chọn thiết bị khác để hiện mã QR."
          />
          <ListRow
            icon={<IconShield size={18} />}
            title="Quét mã QR và xác nhận"
            description="Dùng thiết bị mới để quét mã, sau đó làm theo hướng dẫn của máy."
          />
        </ListGroup>
        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-err-bg px-3 py-2 text-subhead text-err">
            {error}
          </p>
        )}
      </Sheet>
    </>
  );
}
