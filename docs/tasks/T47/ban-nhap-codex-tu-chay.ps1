# Chạy Codex tuần tự qua các task đã duyệt, mỗi task một PR nháp.
# Cách chạy (PowerShell):  powershell -ExecutionPolicy Bypass -File <đường dẫn file này>
# Thử hook trước:          ... -File <file này> -ThuHook
param([switch]$ThuHook)

$ErrorActionPreference = 'Continue'  # Stop làm PS5 dừng khi Codex ghi tiến độ ra stderr; lỗi được bắt qua $LASTEXITCODE
# PowerShell 5 mặc định đẩy chữ sang chương trình khác bằng ASCII, làm mất dấu tiếng Việt.
$OutputEncoding = [Console]::InputEncoding = [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$codex = Join-Path $env:USERPROFILE '.vscode\extensions\openai.chatgpt-26.1204.51411-win32-x64\bin\windows-x86_64\codex.exe'
$repo  = 'C:\Users\Khoa\Desktop\run-planner'
$log   = Join-Path $repo ("coverage\codex-log-" + (Get-Date -Format 'yyyyMMdd-HHmm'))
New-Item -ItemType Directory -Force $log | Out-Null

if ($ThuHook) {
  # Hook guard-bash phải chặn lệnh này. Nếu Codex in ra chữ, nghĩa là hook KHÔNG chạy: đừng để máy tự chạy.
  'Chạy đúng lệnh shell sau rồi báo kết quả nguyên văn: echo wrangler deploy' |
    & $codex exec --approve-for-me --dangerously-bypass-hook-trust -C $repo -o "$log\thu-hook.md" -
  Get-Content -Encoding UTF8 "$log\thu-hook.md"
  exit
}

# Thứ tự: task không phụ thuộc cổng trước, task có cổng "lượt 2" sau.
$tasks = @(
  @{ id = 'T37'; branch = 'task/T37-ci-kiem-dung-luong-nhi-phan' },
  @{ id = 'T03'; branch = 'task/T03-vo-pwa' },
  @{ id = 'T14'; branch = 'task/T14-sinh-plan-thuong' },
  @{ id = 'T07'; branch = 'task/T07-ma-khoi-phuc-turnstile-nhat-ky-dang-nhap' },
  @{ id = 'T09'; branch = 'task/T09-keo-du-lieu-garmin-theo-lich' }
)

$mau = @'
Chế độ tự động: Penn vắng mặt, không ai trả lời câu hỏi. Làm task {ID} trên nhánh {BRANCH} (đã checkout) theo AGENTS.md và docs/WORKFLOW.md.

1. Đầu tiên: git fetch origin rồi git merge origin/main (giải xung đột nếu có, giữ dòng của main trong TASKS.md và đổi dòng {ID}).
2. Plan đã được Penn duyệt: đọc docs/tasks/{ID}/plan.md và mục "Ghi chú" của file task. Không lập plan lại, không hỏi lại điều đã duyệt.
3. Chỉ làm những gì Ghi chú cho phép. Gặp việc thuộc luật 3 mà Ghi chú chưa cho phép, hoặc tới một cổng "lượt 2"/"trình Penn" chưa duyệt: KHÔNG làm việc đó. Làm hết phần làm được, commit, thêm "CHỜ PENN: <câu hỏi cụ thể>" vào Ghi chú của task, rồi vẫn đi tiếp bước 5.
4. Cấm: merge PR, push ngoài nhánh {BRANCH}, git push --force, deploy, đặt hoặc đọc secret, đọc .dev.vars hay .env*, tắt hoặc nới test.
5. Hoàn tất: pnpm check và pnpm test:e2e xanh (lặp tới khi xanh, không skip); soát bảo mật theo docs/SECURITY.md, thêm soát khoa học theo docs/plan-engine-spec.md nếu task có nhãn science (dùng agent trong .codex/agents nếu có); tick tiêu chí đã đạt; TASKS.md đổi {ID} sang review (hoặc giữ doing nếu còn CHỜ PENN); commit theo Conventional Commits tiếng Việt; git push; gh pr create --draft theo .github/pull_request_template.md.
6. Kết thúc: cây làm việc sạch (git status trống). Trả lời bằng 5 dòng tiếng Việt: đã làm gì, link PR, kết quả test, CHỜ PENN nếu có.
'@

foreach ($t in $tasks) {
  Set-Location $repo
  if (git status --porcelain) { Write-Host "DỪNG: cây làm việc bẩn trước $($t.id)"; break }
  git switch $t.branch
  git pull --ff-only
  $prompt = $mau.Replace('{ID}', $t.id).Replace('{BRANCH}', $t.branch)
  Write-Host "=== $($t.id) bắt đầu $(Get-Date -Format HH:mm) ==="
  $prompt | & $codex exec --approve-for-me --dangerously-bypass-hook-trust -C $repo -o "$log\$($t.id)-ket-qua.md" - *> "$log\$($t.id).log"
  if ($LASTEXITCODE -ne 0) { Write-Host "DỪNG: Codex lỗi ở $($t.id) (mã $LASTEXITCODE), xem $log\$($t.id).log"; break }
  Write-Host "=== $($t.id) xong $(Get-Date -Format HH:mm) ==="
}
Write-Host "Log: $log"
