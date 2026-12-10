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
- [x] Không lời gọi `git` nào trong `scripts/harness/**/*.test.mjs` kế thừa biến `GIT_*` của tiến trình cha.
- [x] Test hồi quy đỏ trên code cũ, xanh sau khi sửa.
- [x] Chạy thử thật: tạo worktree phụ, commit và push một nhánh `task/*` từ đó, `.git/config`, các nhánh và `origin/*` không đổi. Ghi kết quả vào Ghi chú.
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

## Test bắt buộc
- Unit test cho hàm lọc env và test hồi quy `GIT_DIR` (`scripts/harness/*.test.mjs`)

## Ghi chú
_Agent điền khi làm._

### Penn duyệt tạo task ngày 2026-12-10

- Penn: "ừ tạo task harness sửa test đó." Luật 3: task sửa harness (`scripts/harness/`), cần mở khoá file bảo vệ khi code. Không cài thư viện mới.
- Vẫn theo `/task`: lập plan, trình Penn, chờ duyệt rồi mới code.

### Plan lượt 1 · Penn duyệt 2026-12-10 ("đồng ý mặc định")

- Helper `scripts/harness/git-env.mjs`: `cleanGitEnv()` bỏ mọi khoá khớp `/^GIT_/i` (kể cả khoá truyền thêm), và các hàm bọc `git`/`gitOut`/`spawnClean`. Mọi test trong `scripts/**/*.test.mjs` gọi tiến trình con qua đây.
- Test hồi quy: repo "thật" giả R trong thư mục tạm; chạy vitest con với `GIT_DIR=R/.git` trên các ca có ghi git, so config/ref/HEAD của R trước và sau.
- Câu trả lời của Penn (đều theo đề xuất):
  1. Mở phạm vi sang `scripts/check-binary-size.test.mjs` và thêm `setupFiles` cho project `scripts` trong `vitest.config.ts` để xoá `GIT_*` khỏi env của worker: **có**.
  2. Chạy thử thật worktree phụ: **agent làm**, sao lưu `.git/config` và `git for-each-ref` trước/sau, push nhánh thử `task/T48-thu` rồi xoá trên remote.
  3. Test hồi quy lọc `-t`, chỉ giữ các ca có ghi git: **có**.
  4. Test tĩnh "chỉ `git-env.mjs` được import `node:child_process` trong `scripts/**/*.test.mjs`": **có**.
  5. Làm trên nhánh `task/T48-test-git-tach-repo-that` ở worktree chính: **có**. Nhánh cũ đã squash vào main (PR #26), nên merge `origin/main` vào thay vì tạo lại, để khỏi phải force push.

### Kết quả lượt 1 (Claude, 2026-12-10)

- **Hồi quy đỏ trên code cũ** (commit `be43b2c`, chưa sửa test khác): repo giả bị ghi `bare = true` và `worktree = …\Temp\guard-…`, đúng như sự cố. Test tĩnh liệt kê ba file tự import `child_process`.
- **Sau khi sửa** (`321d756`): project `scripts` đạt 126 ca (1 skip sẵn có). Kiểm thêm: tạm bỏ `setupFiles` thì repo giả không bị ghi, nhưng ca `checkBinarySize` chạy ngay trong tiến trình test vẫn đọc nhầm `GIT_DIR` và đỏ. Vậy cần cả hai lớp: helper và `setupFiles`.
- `pnpm check`: 743 ca đạt (1 skip sẵn có). `pnpm test:e2e`: 159 ca đạt (3 skip sẵn có).
- **Chạy thử thật:** tạo worktree phụ (trong scratchpad) với nhánh `task/T48-thu` từ `321d756`. Chạy `pnpm install --offline --frozen-lockfile`, không tải gói mới. Commit rỗng rồi `git push -u`. Hook `pre-push` `quick` chạy đủ 743 ca và đạt. So với bản sao lưu trước đó:
  - `.git/config`: chỉ thêm mục upstream `[branch "task/T48-thu"]` do `-u`, không có `core.bare`/`core.worktree`;
  - `for-each-ref` (trừ nhánh thử) và `HEAD` của worktree chính không đổi;
  - không có `task/T99-thu`.

  Sau đó xoá nhánh thử trên remote và ở máy, `git worktree prune`. `.git/config` khớp lại bản trước.

### Review lượt 1 (Claude, 2026-12-10)

- security-reviewer: **ĐẠT**. Không có Critical/High. security-scan sạch (máy thiếu gitleaks, osv-scanner, semgrep nên bỏ qua; CI vẫn quét). 50/50 E2E bảo mật đạt.
- code-reviewer: không có mục Phải sửa.
- Đã sửa theo review:
  - test hồi quy đọc báo cáo JSON của vitest con và kiểm đúng 6 ca đã chạy, để đổi tên ca thì `-t` không âm thầm bỏ qua hết (Medium bảo mật, Nên sửa code);
  - test tĩnh bắt cả backtick;
  - chỉ `git-env.test.mjs` được dùng `spawnUnfiltered`.
- Để lại (Low): `checkBinarySize` gọi git ngay trong tiến trình, chỉ được `setupFiles` của project `scripts` che. Ngoài test thì kế thừa env là hành vi đúng.
