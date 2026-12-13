import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { plansApi } from './api';

const desktopQuery = '(min-width: 900px)';
const matchesDesktop = () => window.matchMedia(desktopQuery).matches;
function subscribeDesktop(callback: () => void) {
  const query = window.matchMedia(desktopQuery);
  query.addEventListener('change', callback);
  return () => query.removeEventListener('change', callback);
}

/** The sidebar and the list share the first page for the current signed-in user. */
export function usePlanList(userId: string | undefined, showingList: boolean) {
  const desktop = useSyncExternalStore(subscribeDesktop, matchesDesktop);
  const [request, setRequest] = useState<{
    userId: string;
    result?: Awaited<ReturnType<typeof plansApi.list>>;
  }>();
  const active = useRef<AbortController | undefined>(undefined);
  const owner = useRef<string | undefined>(undefined);
  const cancel = useCallback(() => {
    active.current?.abort();
    active.current = undefined;
  }, []);
  const clear = useCallback(() => {
    owner.current = undefined;
    cancel();
    setRequest(undefined);
  }, [cancel]);
  const load = useCallback(() => {
    if (!userId || owner.current !== userId || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setRequest({ userId });
    void plansApi.list(undefined, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      active.current = undefined;
      setRequest({ userId, result });
    });
  }, [userId]);

  useLayoutEffect(() => {
    owner.current = userId;
    return () => {
      owner.current = undefined;
      cancel();
    };
  }, [cancel, userId]);
  useListOnEntry(desktop, load);
  useListOnEntry(showingList, load);

  const result = request?.userId === userId ? request?.result : undefined;
  function activated() {
    if (!userId || owner.current !== userId) return;
    cancel();
    setRequest(undefined);
    if (matchesDesktop()) load();
  }
  return {
    data: result?.data,
    activeForSidebar: desktop ? result?.data?.active : undefined,
    error: result?.error?.message,
    load,
    clear,
    activated,
  };
}

function useListOnEntry(enabled: boolean, load: () => void) {
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    queueMicrotask(() => {
      if (current) load();
    });
    return () => {
      current = false;
    };
  }, [enabled, load]);
}
