# T48 · Test harness không ghi vào repo thật khi chạy trong git hook

| | |
|---|---|
| Giai đoạn | M0 · Nền tảng |
| Module | harness (`scripts/harness/`) |
| Phụ thuộc | T34, T35 |
| Nhãn | `security` |
| Màn hình mẫu | — |
| Spec | — |

## Mục tiêu
Test trong `scripts/harness` tạo repo git tạm phải luôn chạy tách biệt, kể cả khi vitest được gọi từ hook `pre-push` trong một git worktree phụ. Sự cố 2026-12-10 lúc 14:11: push nhánh T14 từ worktree phụ chạy hook `quick`. Git đặt `GIT_DIR` (và các biến `GIT_*` khác) cho hook. `hooks.test.mjs` và `guards.test.mjs` gọi `git init`/`git checkout`/`git commit` trong thư mục tạm nhưng kế thừa các biến đó, nên đã:
- ghi `core.bare = true` và `core.worktree = <thư mục tạm guard-*>` vào `.git/config` chung;
- tạo nhánh rác `task/T99-thu` (commit "init", "x") và chuyển HEAD của worktree sang nhánh đó;
- ghi đè `refs/remotes/origin/main` và `origin/HEAD` sang commit rác.

Claude đã khôi phục tay (đặt lại `core.bare`, bỏ `core.worktree`, xoá nhánh rác, `git fetch` và `git remote set-head origin main`). Không có gì lên GitHub. Codex đang chạy song song trong thư mục chính lúc đó.

## Phạm vi
1. Một hàm dùng chung trong `scripts/harness/` (ví dụ `cleanGitEnv()`), trả về `process.env` đã bỏ mọi biến bắt đầu bằng `GIT_` (ít nhất `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE`, `GIT_COMMON_DIR`, `GIT_OBJECT_DIRECTORY`, `GIT_PREFIX`). Mọi lời gọi `git` trong test harness (`hooks.test.mjs`, `guards.test.mjs` và test khác nếu có) dùng env này.
2. Tiến trình hook chạy trong test (`spawnSync` node hook) cũng nhận env đã lọc, để hook dưới test không đọc repo thật.
3. Test hồi quy: chạy một test tạo repo tạm với `GIT_DIR` trỏ tới một repo "thật" giả (cũng ở thư mục tạm), rồi kiểm repo đó không đổi config, nhánh hay ref.
4. Ghi vào `docs/AGENT-NOTES.md`: không commit/push từ worktree phụ cho tới khi task này merge, và cách khôi phục nếu gặp lại.

## Ngoài phạm vi
- Đổi cấu hình lefthook hay bỏ test khỏi `pre-push`
- Sửa script chạy Codex (thuộc T47)

## Tiêu chí nghiệm thu
- [ ] Không lời gọi `git` nào trong `scripts/harness/**/*.test.mjs` kế thừa biến `GIT_*` của tiến trình cha.
- [ ] Test hồi quy đỏ trên code cũ, xanh sau khi sửa.
- [ ] Chạy thử thật: tạo worktree phụ, commit và push một nhánh `task/*` từ đó, `.git/config`, các nhánh và `origin/*` không đổi. Ghi kết quả vào Ghi chú.
- [ ] `pnpm check` và `pnpm test:e2e` xanh
- [ ] Qua `security-reviewer`

## Test bắt buộc
- Unit test cho hàm lọc env và test hồi quy `GIT_DIR` (`scripts/harness/*.test.mjs`)

## Ghi chú
_Agent điền khi làm._

### Penn duyệt tạo task ngày 2026-12-10

- Penn: "ừ tạo task harness sửa test đó." Luật 3: task sửa harness (`scripts/harness/`), cần mở khoá file bảo vệ khi code. Không cài thư viện mới.
- Vẫn theo `/task`: lập plan, trình Penn, chờ duyệt rồi mới code.
