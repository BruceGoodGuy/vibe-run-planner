import { Button, Card, StickyActionBar, formatNumberVi } from '@run-planner/ui';
import { useEffect, useState, type ReactNode } from 'react';
import { PLAN_DATA_PATH } from '../../lib/plan-attempt';
import { profileApi } from './api';
import { formatObservation, temperatureHelp } from './profile-text';

function Step({
  number,
  title,
  active = false,
  children,
}: {
  number: number;
  title: string;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <Card className={active ? 'border-2 border-cobalt! p-4' : 'p-4'}>
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ${
            number === 1 ? 'bg-good-bg text-good' : active ? 'bg-cobalt text-on-tint' : 'bg-track'
          }`}
        >
          {number === 1 ? '✓' : number}
        </span>
        <div className="min-w-0 grow">
          <h2 className="m-0 text-base leading-tight font-bold">{title}</h2>
          {children}
        </div>
      </div>
    </Card>
  );
}

export function OnboardingScreen({
  attemptId,
  navigate,
}: {
  attemptId: string;
  navigate: (path: string) => void;
}) {
  const [status, setStatus] = useState<{ syncedAt: string | null } | { error: string }>();
  const [temperature, setTemperature] = useState<number | null>();
  const [retry, setRetry] = useState(0);
  const step = retry > 0 ? 3 : 2;

  useEffect(() => {
    const request = new AbortController();
    void profileApi.syncStatus(request.signal).then((result) => {
      if (request.signal.aborted) return;
      setStatus(result.data ? { syncedAt: result.data.lastSyncedAt } : { error: result.error });
    });
    return () => request.abort();
  }, [retry]);

  useEffect(() => {
    const request = new AbortController();
    void profileApi.get(attemptId, request.signal).then(({ data }) => {
      if (!request.signal.aborted) setTemperature(data?.raceTemperatureC ?? null);
    });
    return () => request.abort();
  }, [attemptId]);

  return (
    <main className="mx-auto flex min-h-[100dvh] w-full max-w-[720px] flex-col gap-3 px-4 tabular-nums">
      <header className="sticky top-0 z-10 -mx-4 bg-sticky pt-[max(8px,env(safe-area-inset-top))] text-center backdrop-blur-md">
        <h1 className="mb-0 mt-1 text-headline font-bold">Thiết lập Run Planner</h1>
        <p className="mb-2 mt-0 text-footnote text-ink-2">Bước {step}/4</p>
        <div aria-hidden="true" className="grid h-1 grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className={index < step ? 'bg-cobalt' : 'bg-track'} />
          ))}
        </div>
      </header>
      <h2 className="m-0 text-title-1 font-bold">Nối Garmin để app đọc lịch sử tập</h2>
      <Step number={1} title="Passkey cho iPhone">
        <p className="m-0 text-[13px] text-ink-2">Đã đăng nhập bằng tài khoản có passkey.</p>
      </Step>
      <Step number={2} title="Nối Garmin" active={step === 2}>
        <p className="mt-1 mb-3 text-[13px] leading-relaxed text-ink-2">
          Kết nối Garmin với intervals.icu để app đồng bộ buổi chạy và các chỉ số sức khoẻ.
        </p>
        <p className="m-0 text-footnote text-ink-2">
          Trong cài đặt intervals.icu, kết nối Garmin và bật nhập hoạt động cùng dữ liệu sức khoẻ.
        </p>
      </Step>
      <Step number={3} title="Kiểm tra đồng bộ" active={step === 3}>
        <div className="mt-2 rounded-xl bg-subtle p-3 text-sm">
          <p className="m-0 font-bold">Đồng bộ qua intervals.icu</p>
          <p role="status" className="mt-1 mb-0">
            {!status
              ? 'Đang kiểm tra đồng bộ…'
              : 'error' in status
                ? status.error
                : status.syncedAt
                  ? `Đồng bộ lần cuối: ${formatObservation(status.syncedAt)}`
                  : 'Chưa có lần đồng bộ thành công.'}
          </p>
        </div>
        <p className="mt-1 mb-0 text-[13px] leading-relaxed text-ink-2">
          Nếu app chưa được kết nối với tài khoản intervals.icu, cần cấu hình kết nối trên máy chủ.
        </p>
      </Step>
      <Step number={4} title="Đặt mục tiêu và tạo plan">
        <p className="mt-1 mb-2 text-[13px] leading-relaxed text-ink-2">
          {typeof temperature === 'number'
            ? `Hồ sơ đã có nhiệt độ lúc xuất phát: ${formatNumberVi(temperature)} °C.`
            : temperatureHelp}
        </p>
        <Button variant="secondary" onClick={() => navigate(PLAN_DATA_PATH)} fullWidth>
          Dữ liệu lập plan
        </Button>
      </Step>
      <StickyActionBar className="z-[2] -mx-4 mt-auto flex-row! gap-2 px-4">
        <Button variant="secondary" aria-label="Để sau, vào app" onClick={() => navigate('/')}>
          Để sau
        </Button>
        <Button
          className="grow"
          disabled={!status}
          onClick={() => {
            setStatus(undefined);
            setRetry((value) => value + 1);
          }}
        >
          Kiểm tra đồng bộ
        </Button>
      </StickyActionBar>
    </main>
  );
}
