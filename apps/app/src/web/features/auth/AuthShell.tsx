import { IconCalendar, IconPulse, IconShield, IconSwap } from '@run-planner/ui';
import type { ReactNode } from 'react';
import './auth.css';

export function AuthStage({ showMobileIntro = false }: { showMobileIntro?: boolean }) {
  return (
    <div className={showMobileIntro ? 'auth-stage auth-stage--intro' : 'auth-stage'}>
      <div className="auth-brand">
        <span className="auth-brand-mark" aria-hidden="true">
          <IconPulse size={24} />
        </span>
        <span className="auth-brand-wordmark">Run Planner</span>
      </div>
      {showMobileIntro && (
        <>
          <h1 className="auth-mobile-title">Run Planner</h1>
          <p className="auth-mobile-intro">Plan chạy bộ cá nhân, theo lịch tập của bạn.</p>
          <ul className="auth-benefits" role="list">
            <li>
              <span>
                <IconCalendar size={18} />
              </span>
              Plan tính từ lịch sử chạy của bạn
            </li>
            <li>
              <span>
                <IconSwap size={18} />
              </span>
              Tự sửa từng bài khi cần
            </li>
            <li>
              <span>
                <IconShield size={18} />
              </span>
              Không có mật khẩu để lộ
            </li>
          </ul>
        </>
      )}
      <div className="auth-stage-copy">
        <p className="text-large-title font-bold">Plan chạy bộ của riêng bạn.</p>
        <p className="text-body text-on-stage-2">
          Lập plan từ lịch sử chạy và điều chỉnh từng bài khi cần.
        </p>
      </div>
    </div>
  );
}

export function AuthShell({ login = false, children }: { login?: boolean; children: ReactNode }) {
  return (
    <main className={login ? 'auth-split auth-login' : 'auth-split auth-setup'}>
      <AuthStage showMobileIntro={login} />
      <div className="auth-panel">
        <div className="auth-card">{children}</div>
      </div>
    </main>
  );
}

export function AuthAlert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="m-0 rounded-xl bg-err-bg px-3.5 py-3 text-sm text-err">
      {children}
    </p>
  );
}
