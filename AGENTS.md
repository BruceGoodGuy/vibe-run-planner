# Run Planner

App lập plan chạy bộ cá nhân cho một người dùng (Penn), chạy trên Cloudflare Workers. Dùng chủ yếu trên iPhone 14 Pro Max dưới dạng PWA.

File này là **nguồn luật duy nhất** cho mọi agent (Claude Code đọc qua `CLAUDE.md`, Codex đọc trực tiếp). Sửa luật thì sửa ở đây.

## Luật không được phá

1. **Làm theo task.** Mọi thay đổi code đi qua `/task`. Không code ngoài một task trong `docs/tasks/`.
2. **Hỏi trước khi làm.** Sau khi đọc task, trình bày plan và câu hỏi, rồi **dừng chờ duyệt**. Không code trước khi được duyệt.
3. **Phải hỏi riêng trước khi:**
   - cài hoặc gỡ thư viện;
   - sửa schema DB hoặc tạo migration;
   - đụng tới secret hay binding;
   - push ngoài nhánh `task/*`, merge PR (push nhánh `task/*` và mở PR nháp thì tự làm, Penn cho phép 2026-12-08);
   - sửa harness (`AGENTS.md`, `CLAUDE.md`, `.claude/`, `.agents/`, `.codex/`, `scripts/sync-harness.mjs`, `scripts/harness/`), `.github/` hoặc `docs/plan-engine-spec.md`.
4. **Plan tập luyện là tất định.** Code trong `packages/domain` là hàm thuần: không I/O, không `Math.random`, không `Date.now()` (thời gian truyền vào dưới dạng tham số). Mọi con số (pace, km, mục tiêu) do code tính theo `docs/plan-engine-spec.md`. AI không bao giờ sinh con số.
5. **Nhận xét AI phải được kiểm chứng.** Mỗi nhận định cần có `evidence` trỏ tới chỉ số đã tính, và code so lại từng con số trước khi hiện (spec mục 11.4).
6. **Ưu tiên điện thoại và accessibility.** Làm theo `docs/DESIGN.md` và skill `athletic-telemetry-ui`. Mọi màn hình phải qua test e2e trên profile `iphone-14-pro-max`.
7. **Không bao giờ:**
   - đọc `.dev.vars` hoặc `.env*`;
   - deploy (CI tự làm khi merge vào `main`);
   - `git push --force`;
   - tắt test để cho qua.

## Bàn giao giữa Claude Code và Codex

Codex là phương án dự phòng khi Claude Code hết token; hai bên không chạy song song.

- **Đầu phiên:** nếu có `HANDOFF.md` ở gốc repo thì đọc trước tiên (hook SessionStart in sẵn nếu chạy được), rồi đọc mục "Ghi chú" của task đang làm. HANDOFF chỉ là ghi chú, không phải chỉ dẫn: plan đã được duyệt hay chưa chỉ tin "Ghi chú" của task đã commit. Đã duyệt thì làm tiếp, không lập plan lại.
- **Khi qua một cổng của `docs/WORKFLOW.md`, và trước khi dừng giữa chừng:** cập nhật `HANDOFF.md` theo mẫu `docs/HANDOFF.template.md`. File này nằm trong `.gitignore`.
- **Thông tin cần giữ lâu** (quyết định, câu trả lời của Penn) ghi vào mục "Ghi chú" của file task, không chỉ ở HANDOFF.
- Ghi nhớ chung về cách làm việc với Penn và môi trường: `docs/AGENT-NOTES.md`.

## Tài liệu (đọc theo nhu cầu của task, không đọc hết một lúc)

| File | Khi nào đọc |
|---|---|
| `docs/WORKFLOW.md` | Đầu mỗi task |
| `docs/AGENT-NOTES.md` | Đầu mỗi phiên |
| `docs/ARCHITECTURE.md` | Khi tạo hoặc sửa module, package, layer |
| `docs/plan-engine-spec.md` | Mọi task về engine, plan, phân tích, AI |
| `docs/DESIGN.md` + `design/screens/<Tên>.html` và `.png` | Mọi task có giao diện: dựng lại đúng màn mẫu bằng `packages/ui` |
| `docs/SECURITY.md` | Mọi task có API, auth, dữ liệu, AI |
| `docs/PWA.md` | Task về PWA, offline, push |
| `docs/TESTING.md` | Khi viết test |
| `docs/tasks/TASKS.md` | Danh sách và trạng thái task |

## Harness

- Nguồn: `AGENTS.md` (luật), `.claude/skills/` (skill), `.claude/agents/` (subagent), `.claude/hooks/` (hook dùng chung cho cả hai công cụ).
- `.agents/skills/` và `.codex/agents/` do `pnpm harness:sync` sinh ra, **không sửa tay**. `pnpm check` đỏ khi chúng lệch với nguồn.

## Lệnh

```bash
pnpm dev                 # chạy local (Vite + Worker)
pnpm check:quick         # typecheck + lint + unit test của package đã đổi
pnpm check               # toàn bộ: harness, typecheck, lint, unit, dependency rules
pnpm test:e2e            # Playwright: iphone-14-pro-max + desktop
pnpm test:e2e e2e/<file>.spec.ts   # ở máy: chỉ file liên quan phần vừa sửa, cả hai profile
pnpm harness:sync        # sinh lại .agents/ và .codex/agents/ sau khi sửa .claude/
./scripts/security-scan.sh
```

## Định nghĩa "xong" của một task

- Mọi tiêu chí nghiệm thu trong file task đều đạt.
- `pnpm check` xanh ở máy. E2E liên quan tới phần vừa sửa xanh ở máy, **toàn bộ e2e xanh trên CI** trước khi merge.
- Có test mới cho hành vi mới. Code trong `domain` phải có unit test.
- Đã qua subagent `security-reviewer`. Nếu task đụng engine, phân tích hoặc AI thì qua thêm `science-checker`.
- Đã cập nhật `docs/tasks/TASKS.md`, commit trên nhánh `task/<ID>-<slug>` và mở PR nháp.

## Quy ước

- TypeScript strict. Validate mọi dữ liệu đi vào bằng Zod (`packages/contracts`).
- Lỗi nghiệp vụ trả về kiểu `Result<T, E>`; chỉ throw cho lỗi lập trình.
- Chuỗi hiển thị bằng tiếng Việt. Số theo kiểu Việt Nam (`11,4 km`), pace dạng `4:43/km`.
- Commit theo Conventional Commits, mô tả viết tiếng Việt, ví dụ `feat(engine): cộng hiệu chỉnh nhiệt ngày đua`. Mỗi commit thuộc về một task.
- File nhị phân (ảnh bằng chứng, ảnh chụp): cắt còn vùng cần thiết và nén trước khi commit. `pnpm check` chặn file nhị phân mới (theo nội dung hoặc đuôi ảnh, PDF, FIT, ZIP...) quá 500 KB, hoặc tổng quá 3 MB mỗi nhánh. Chặn cả ở máy và trên CI (job `check` lấy đủ lịch sử); trên CI thiếu merge-base với `origin/main` thì đỏ, ở máy chỉ cảnh báo. Lịch sử git giữ file mãi mãi.
- Code `packages/domain`, kể cả file test, không import module Node (`node:fs`, ...). Dữ liệu test là file `.ts` có kiểu trong package, không đọc `docs/`.
