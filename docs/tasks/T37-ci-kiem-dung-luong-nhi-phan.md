# T37 · CI kiểm dung lượng file nhị phân

| | |
|---|---|
| Giai đoạn | M0 · Nền tảng |
| Module | công cụ (`.github/workflows/ci.yml`, `scripts/check-binary-size.mjs`) |
| Phụ thuộc | T36 |
| Nhãn | security |
| Màn hình mẫu | — |
| Spec | `AGENTS.md` mục Quy ước (file nhị phân) |

## Mục tiêu
Luật dung lượng file nhị phân của T36 chặn được cả trên CI, không chỉ ở máy. Hiện job `check` clone nông nên không có `origin/main`, và script chỉ cảnh báo rồi cho qua.

## Phạm vi
- Job `check` trong `.github/workflows/ci.yml` có `origin/main` để tính merge-base: `fetch-depth: 0` ở bước checkout, hoặc fetch riêng `main` với độ sâu đủ dùng. Giữ `persist-credentials: false`.
- `scripts/check-binary-size.mjs`: khi chạy trên CI (`CI=true`) mà không có `origin/main` thì báo lỗi, không cho qua, để cấu hình CI sai không âm thầm tắt luật. Ở máy vẫn chỉ cảnh báo.
- Cập nhật câu "CI clone nông nên hiện chỉ cảnh báo" trong `AGENTS.md`.

## Ngoài phạm vi
- Workflow `deploy.yml`, `security.yml` (không chạy `pnpm check`).
- Đổi ngưỡng 500 KB và 3 MB.

## Tiêu chí nghiệm thu
- [x] Trên PR, log CI có dòng `OK: … file nhị phân mới` (không còn "Cảnh báo: Không có origin/main").
- [x] PR thử có file nhị phân quá ngưỡng thì job `check` đỏ (thử trên nhánh nháp, xoá sau).
- [x] `CI=true` mà không có `origin/main` thì script thoát mã 1 (unit test).
- [x] `pnpm check` và `pnpm test:e2e` xanh
- [x] Qua `security-reviewer`

## Test bắt buộc
- Unit test cho nhánh `CI=true` không có `origin/main`.

## Ghi chú
_Agent điền khi làm._

- Tạo 2026-12-09 từ review T36 (security-reviewer, Medium). Penn: "có, tạo task thêm fetch-depth cho CI". Sửa `.github/` thuộc luật 3: plan phải được Penn duyệt riêng.

### Penn duyệt lượt 1 ngày 2026-12-10

- Plan: `docs/tasks/T37/plan.md` (Codex lập 2026-12-09). Claude soạn phần duyệt đêm 2026-12-09, Penn xác nhận sáng 2026-12-10: "Tôi đồng ý hết các đề xuất".
- Luật 3: Penn cho phép sửa `.github/workflows/ci.yml` (chỉ job `check`), `scripts/check-binary-size.mjs` và test, dòng luật file nhị phân trong `AGENTS.md`.
- Q1: checkout đầy đủ (`fetch-depth: 0`) chỉ ở job `check`. `CI=true` mà thiếu `origin/main` hoặc merge-base thì exit 1; chạy local vẫn chỉ cảnh báo.
- Q2: thử đỏ ngay trong PR nháp của T37 ở repo chính. File thử gồm 512.001 byte 0 (git nén còn khoảng 1 KB). Commit tạm, xác nhận job `check` đỏ, rồi revert bằng commit mới, không force-push. Ghi link run đỏ vào đây. Merge squash nên file không vào lịch sử `main`.

### Tiến độ ngày 2026-12-10

- CLI báo lỗi và thoát mã 1 khi `CI=true` mà thiếu merge-base. Ở máy, lệnh cảnh báo và thoát mã 0. Test CLI kiểm cả trường hợp thiếu ref và có ref nhưng thiếu tổ tiên chung.
- Kết quả trên worktree cô lập: `pnpm check` đạt 661 test. `pnpm test:e2e` đạt 125 test, với một ca passkey chỉ chạy trên Chromium đã được loại khỏi WebKit theo cấu hình hiện có.
- Security review đạt cho phần script và test đã commit, không có phát hiện High/Critical. Giữ T37 ở `doing` vì checkout nông sẽ làm PR nháp dừng ở lỗi thiếu merge-base.
- Gitleaks và Semgrep sạch, E2E bảo mật đạt 50 test. Lệnh OSV trong script quét lỗi nhận diện lockfile trên Windows. Chạy riêng `osv-scanner scan source --lockfile pnpm-lock.yaml` quét 558 gói, áp dụng ngoại lệ esbuild của T08 và không báo vấn đề còn lại.
- CHỜ PENN: Penn có thể mở lại Codex với `RUN_PLANNER_ALLOW_PROTECTED=1` không? Hook chặn ghi `.github/workflows/ci.yml` và `AGENTS.md` trong phiên này dù lượt 1 đã duyệt. Sau khi sửa hai file, cần kiểm dòng `OK` trên CI và chạy thử đỏ đã duyệt, rồi revert file thử.

### Claude làm tiếp ngày 2026-12-10 (Penn: "đồng ý cả 3, làm T37 trước")

- Review PR #20 (code-reviewer, security-reviewer): ĐẠT, không có High/Critical. Phải sửa: thiếu `fetch-depth: 0` (merge nguyên trạng làm đỏ CI mọi PR), câu luật trong `AGENTS.md` đã sai, hai tiêu chí bị tick sớm (đã bỏ tick).
- `ci.yml`: chỉ job `check` thêm `fetch-depth: 0`; giữ `persist-credentials: false`, `pull_request`, `contents: read`, action ghim SHA. `AGENTS.md`: CI nay chặn như ở máy.
- Script (Low từ security-reviewer): dò byte 0 cả file đã track (`.gitattributes` như `*.dat diff` từng lách được), tách numstat theo hai tab đầu (tên file có xuống dòng), escape ký tự điều khiển khi in tên file (chặn chèn lệnh `::…::` vào log CI), thông báo so bằng byte. Ca tên file có xuống dòng chỉ chạy trên Linux (Windows không tạo được tên đó).
- Giới hạn đã biết, chấp nhận: script so cây cuối với merge-base, nên file lớn thêm rồi xoá giữa các commit vẫn qua (squash merge nên không vào `main`); người viết PR có thể sửa workflow hoặc script để tắt cổng, đây là cổng chống sơ suất, không phải ranh giới bảo mật.
- CI sau khi sửa: run 48463552008, job `check` in `OK: 0 file nhị phân mới, trong ngưỡng.`
- Thử đỏ: commit `14931c7` thêm `docs/tasks/T37/thu-do.bin` (512.001 byte 0). Run 48464170407, job `check` đỏ với `docs/tasks/T37/thu-do.bin: 512.001 byte > 512.000 byte (500 KB) mỗi file`, e2e bị bỏ qua. Đã revert bằng commit mới, không force-push. Merge squash nên file không vào `main`.
- Máy local: `pnpm check` 663 test đạt (1 ca chỉ chạy Linux), `pnpm test:e2e` 125 đạt.
- Security-reviewer vòng 2 (phần sửa cuối): ĐẠT, ba lỗi vòng 1 đã sửa, `security-scan.sh` sạch. Đã sửa thêm Low `maxBuffer` 64 MB cho lệnh git. Còn lại Low chấp nhận: so trạng thái cuối nên phải merge squash; `safePath` chưa escape C1 và U+2028/2029 (GitHub chỉ nhận lệnh `::` ở đầu dòng tách bằng `\n`).
