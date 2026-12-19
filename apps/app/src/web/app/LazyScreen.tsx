import { Button } from '@run-planner/ui';
import { Component, Suspense, type ReactNode } from 'react';

/** Chỗ giữ khi màn đang tải chunk (T32). Thường chỉ chớp qua vì chunk đã nằm trong precache. */
function ScreenLoading() {
  return (
    <p role="status" className="m-0 px-4 py-6 text-body text-ink-2">
      Đang tải…
    </p>
  );
}

type BoundaryState = { failed: boolean };

/**
 * Bắt lỗi nạp chunk của màn tải lười (mất mạng trước khi service worker cài xong, hoặc
 * chunk cũ đã bị thay sau một bản phát hành) để không làm trắng cả app.
 */
class ScreenBoundary extends Component<{ children: ReactNode; screenKey: string }, BoundaryState> {
  override state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  /** Chuyển sang màn khác thì thử nạp lại thay vì giữ màn lỗi. */
  override componentDidUpdate(previous: { screenKey: string }) {
    if (this.state.failed && previous.screenKey !== this.props.screenKey) {
      this.setState({ failed: false });
    }
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="flex flex-col items-start gap-3 px-4 py-6">
        <h1 className="m-0 text-large-title font-bold">Không tải được màn này</h1>
        <p className="m-0 text-body text-ink-2">
          Có thể mạng vừa mất hoặc app vừa có bản mới. Kiểm tra kết nối rồi tải lại.
        </p>
        <Button onClick={() => window.location.reload()}>Tải lại</Button>
      </div>
    );
  }
}

/** Bọc màn tải lười: hiện "Đang tải…" khi chờ, và màn lỗi có nút tải lại khi nạp hỏng. */
export function LazyScreen({ children, screenKey }: { children: ReactNode; screenKey: string }) {
  return (
    <ScreenBoundary screenKey={screenKey}>
      <Suspense fallback={<ScreenLoading />}>{children}</Suspense>
    </ScreenBoundary>
  );
}
