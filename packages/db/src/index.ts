// Chỉ xuất repository: code ngoài packages/db không chạm được Drizzle hay SQL (vòng qua lọc userId).
export type { RepoDeps } from './client';
export { createRepos, type Repos, type UserRepos } from './repos';
export type { LoginAttempt, NewSession } from './repositories/auth-repo';
export type {
  ClientMeta,
  NewRecoveryCodeRow,
  RecoveryLimitPolicy,
  ReserveError,
  StoredRecoveryCode,
} from './repositories/recovery-repo';
