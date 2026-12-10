// T48: tiến trình con trong test không được kế thừa biến GIT_* của tiến trình cha.
// Khi vitest chạy trong hook git (pre-push), git đặt GIT_DIR, GIT_INDEX_FILE...; lệnh git
// trong repo tạm sẽ ghi thẳng vào repo thật nếu kế thừa chúng (sự cố 2026-12-10).
import { execFileSync, spawnSync } from 'node:child_process';

const GIT_VAR = /^GIT_/i; // không phân biệt hoa thường: tên biến môi trường trên Windows

/** Bản sao `base` gộp `extra`, đã bỏ mọi khoá GIT_* (kể cả trong `extra`). Không sửa `base`. */
export function cleanGitEnv(base = process.env, extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries({ ...base, ...extra })) {
    if (!GIT_VAR.test(k) && v !== undefined) env[k] = v;
  }
  return env;
}

/** Xoá GIT_* khỏi `process.env` của chính tiến trình này (setupFiles của project `scripts`). */
export function stripGitEnv(env = process.env) {
  for (const k of Object.keys(env)) if (GIT_VAR.test(k)) delete env[k];
}

/** `git <args>` trong `cwd`, env sạch, bỏ output. */
export const git = (cwd, ...args) =>
  execFileSync('git', args, { cwd, stdio: 'ignore', env: cleanGitEnv() });

/** `git <args>` trong `cwd`, env sạch, trả stdout. */
export const gitOut = (cwd, ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', env: cleanGitEnv() });

/** `spawnSync` với env đã lọc GIT_* (mặc định lấy từ `process.env`). */
export const spawnClean = (command, args = [], options = {}) =>
  spawnSync(command, args, { ...options, env: cleanGitEnv(options.env ?? process.env) });

/**
 * `spawnSync` giữ nguyên env truyền vào, kể cả GIT_*. Chỉ dùng cho test hồi quy T48,
 * nơi cần dựng lại đúng env mà hook git đặt cho vitest. Không dùng để gọi git.
 */
export const spawnUnfiltered = (command, args, options) => spawnSync(command, args, options);
