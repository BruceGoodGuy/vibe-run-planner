import { useEffect, useState } from 'react';
import { PROPOSALS_EVENT, proposalsApi } from './api';

/** Số đề xuất chờ duyệt cho badge trên tab. Tải lại khi đổi trang hoặc vừa duyệt/từ chối. */
export function useProposalCount(enabled: boolean, path: string): number {
  const [count, setCount] = useState(0);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    window.addEventListener(PROPOSALS_EVENT, bump);
    return () => window.removeEventListener(PROPOSALS_EVENT, bump);
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void proposalsApi.list(controller.signal).then((result) => {
      if (!controller.signal.aborted && result.data) setCount(result.data.pending.length);
    });
    return () => controller.abort();
  }, [enabled, path, tick]);
  return enabled ? count : 0;
}
