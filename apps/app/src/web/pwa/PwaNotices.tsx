import { Button, Card } from '@run-planner/ui';
import { useEffect, useState } from 'react';
import { markIosGuideSeen, type useInstall } from './use-install';

type Props = ReturnType<typeof useInstall> & { online: boolean };

export function PwaNotices({ online, showIosGuide, dismissIosGuide, canInstall, install }: Props) {
  const [installFailed, setInstallFailed] = useState(false);

  useEffect(() => {
    if (showIosGuide) markIosGuideSeen();
  }, [showIosGuide]);

  return (
    <>
      <div
        role={online ? undefined : 'status'}
        aria-live="polite"
        aria-atomic="true"
        className={online ? 'sr-only' : 'rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn'}
      >
        {online ? '' : 'Đang offline.'}
      </div>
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
