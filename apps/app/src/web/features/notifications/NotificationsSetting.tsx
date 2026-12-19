import { Button, ListGroup, ListRow } from '@run-planner/ui';
import { useEffect, useState } from 'react';
import { disablePush, enablePush, readPushState, type PushState } from './push-client';

const TEXT: Record<PushState, { status: string; detail: string }> = {
  loading: { status: 'Đang kiểm tra…', detail: '' },
  needs_install: {
    status: 'Cần thêm vào màn hình chính',
    detail:
      'Trên iPhone, thông báo chỉ chạy khi mở app từ màn hình chính: trong Safari bấm Chia sẻ, chọn "Thêm vào MH chính", rồi mở app từ biểu tượng mới.',
  },
  unsupported: {
    status: 'Không hỗ trợ',
    detail: 'Trình duyệt này không nhận được thông báo. App vẫn chạy bình thường.',
  },
  server_off: {
    status: 'Chưa bật trên máy chủ',
    detail: 'Máy chủ chưa có khoá gửi thông báo. App vẫn chạy bình thường.',
  },
  denied: {
    status: 'Đã chặn',
    detail:
      'Bạn đã chặn thông báo. Muốn bật lại, mở Cài đặt của máy, chọn Thông báo rồi chọn Run Planner. App vẫn chạy bình thường.',
  },
  off: {
    status: 'Đang tắt',
    detail: 'Nhắc bài lúc 6:00 sáng và nhắc chấm RPE khi buổi chạy vừa đồng bộ.',
  },
  on: {
    status: 'Đang bật',
    detail: 'Nhắc bài lúc 6:00 sáng và nhắc chấm RPE khi buổi chạy vừa đồng bộ.',
  },
  error: { status: 'Không tải được', detail: 'Chưa kiểm tra được thông báo. Hãy thử lại.' },
};

/** Mục "Thông báo" của Cài đặt (T30). Chỉ xin quyền khi người dùng bấm nút. */
export function NotificationsSetting() {
  const [state, setState] = useState<PushState>('loading');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void readPushState().then((value) => {
      if (live) setState(value);
    });
    return () => {
      live = false;
    };
  }, []);

  async function toggle(on: boolean) {
    setBusy(true);
    if (on) setState(await enablePush());
    else {
      await disablePush();
      setState(await readPushState());
    }
    setBusy(false);
  }

  const text = TEXT[state];
  const tone = state === 'on' ? 'text-good' : state === 'error' ? 'text-err' : 'text-ink-2';
  return (
    <>
      <ListGroup>
        <ListRow
          title="Nhắc bài và check-in"
          value={<span className={tone}>{text.status}</span>}
          description={text.detail || undefined}
        />
      </ListGroup>
      {(state === 'off' || state === 'error') && (
        <Button variant="secondary" disabled={busy} onClick={() => void toggle(true)}>
          {busy ? 'Đang bật…' : 'Bật thông báo'}
        </Button>
      )}
      {state === 'on' && (
        <Button variant="secondary" disabled={busy} onClick={() => void toggle(false)}>
          {busy ? 'Đang tắt…' : 'Tắt thông báo trên máy này'}
        </Button>
      )}
    </>
  );
}
