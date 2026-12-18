import { Button, Card } from '@run-planner/ui';
import { useEffect, useState } from 'react';
import { markIosGuideSeen, type useInstall } from './use-install';
import type { useServiceWorker } from './use-service-worker';

type Props = ReturnType<typeof useInstall> &
  ReturnType<typeof useServiceWorker> & { online: boolean; queued?: number };

export function PwaNotices({
  online,
  queued = 0,
  showIosGuide,
  dismissIosGuide,
  canInstall,
  install,
  updateReady,
  update,
  dismissUpdate,
}: Props) {
  const [installFailed, setInstallFailed] = useState(false);

  useEffect(() => {
    if (showIosGuide) markIosGuideSeen();
  }, [showIosGuide]);

  return (
    <>
      {/* Vùng live luôn có role: gắn role đúng lúc nội dung đổi thì VoiceOver có thể không đọc. */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={online ? 'sr-only' : 'rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn'}
      >
        {online ? '' : 'Đang offline.'}
      </div>
      <p
        role="status"
        aria-live="polite"
        className={queued > 0 ? 'm-0 rounded-xl bg-card px-4 py-3 text-sm text-ink' : 'sr-only'}
      >
        {queued > 0 ? `${queued} check-in chờ gửi, app tự gửi khi có mạng.` : ''}
      </p>
      {updateReady && (
        <Card
          as="section"
          aria-label="Bản mới"
          className="text-ink [&_:focus-visible]:outline-cobalt"
        >
          <p role="status" className="m-0 text-sm">
            Có bản mới, cập nhật?
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={update}>Cập nhật</Button>
            <Button variant="secondary" onClick={dismissUpdate}>
              Để sau
            </Button>
          </div>
        </Card>
      )}
      {showIosGuide && (
        <Card as="div" className="text-ink [&_:focus-visible]:outline-cobalt">
          <p className="m-0 text-sm">Trong Safari, chọn Chia sẻ rồi Thêm vào màn hình chính.</p>
          <Button variant="secondary" className="self-start" onClick={dismissIosGuide}>
            Đã hiểu
          </Button>
        </Card>
      )}
      {canInstall && (
        <Button
          variant="secondary"
          onClick={() => {
            setInstallFailed(false);
            void install().catch(() => setInstallFailed(true));
          }}
        >
          Cài ứng dụng
        </Button>
      )}
      {installFailed && (
        <p role="alert" className="m-0 rounded-xl bg-err-bg px-4 py-3 text-sm text-err">
          Không mở được lời mời cài. Hãy mở menu của trình duyệt để cài ứng dụng.
        </p>
      )}
    </>
  );
}
