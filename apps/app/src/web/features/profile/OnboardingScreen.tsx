import { Button, Card, formatNumberVi } from '@run-planner/ui';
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
    <main className="mx-auto flex min-h-[100dvh] w-full max-w-[640px] flex-col gap-3.5 px-5 pt-[max(24px,env(safe-area-inset-top))] pb-[max(32px,env(safe-area-inset-bottom))] tabular-nums">
      <header>
        <p className="m-0 text-sm text-ink-2">Bước 2 / 4</p>
        <h1 className="mt-0.5 mb-2 text-[26px] font-bold">Thiết lập Run Planner</h1>
        <div aria-hidden="true" className="grid h-1.5 grid-cols-4 gap-1">
          {Array.from({ length: 4 }, (_, index) => (
            <div
              key={index}
              className={`rounded-full ${index < 2 ? 'bg-cobalt' : 'bg-hairline'}`}
            />
          ))}
        </div>
      </header>
      <Step number={1} title="Passkey cho iPhone">
        <p className="m-0 text-[13px] text-ink-2">Đã đăng nhập bằng tài khoản có passkey.</p>
      </Step>
      <Step number={2} title="Nối Garmin" active>
        <p className="mt-1 mb-3 text-[13px] leading-relaxed text-ink-2">
          Kết nối Garmin với intervals.icu để app đồng bộ buổi chạy và các chỉ số sức khoẻ.
        </p>
        <div className="rounded-xl bg-subtle p-3 text-sm">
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
        <Button
          className="mt-3"
          disabled={!status}
          onClick={() => {
            setStatus(undefined);
            setRetry((value) => value + 1);
          }}
        >
          Kiểm tra đồng bộ
        </Button>
      </Step>
      <Step number={3} title="Nối intervals.icu">
        <p className="mt-1 mb-0 text-[13px] leading-relaxed text-ink-2">
          Trong cài đặt intervals.icu, kết nối Garmin và bật nhập hoạt động cùng dữ liệu sức khoẻ.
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
      <Button variant="ghost" className="text-ink-2!" onClick={() => navigate('/')}>
        Để sau, vào app
      </Button>
    </main>
  );
}
