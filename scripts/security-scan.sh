#!/usr/bin/env bash
# Quét bảo mật local. Mặc định chỉ quét thay đổi so với main; --full để quét toàn repo.
set -uo pipefail
cd "$(dirname "$0")/.."
FULL=0; [ "${1:-}" = "--full" ] && FULL=1
status=0
has() { command -v "$1" >/dev/null 2>&1; }

echo "== gitleaks"
if has gitleaks; then
  if [ $FULL = 1 ]; then gitleaks detect --no-banner --redact || status=1
  else gitleaks detect --no-banner --redact --log-opts="main..HEAD" || status=1; fi
else echo "(bỏ qua: chưa cài gitleaks; CI vẫn quét)"; fi

echo "== osv-scanner"
if has osv-scanner; then osv-scanner scan source --lockfile=pnpm-lock.yaml . || status=1
else echo "(bỏ qua: chưa cài osv-scanner; CI vẫn quét)"; fi

echo "== semgrep"
if has semgrep; then
  # PYTHONUTF8: Python trên Windows đọc rule tiếng Việt trong .semgrep/ bằng cp1252 nếu thiếu.
  PYTHONUTF8=1 semgrep scan --error --quiet --config p/typescript --config p/react --config p/owasp-top-ten --config .semgrep/ \
    --exclude node_modules --exclude dist --exclude design . || status=1
else echo "(bỏ qua: chưa cài semgrep; CI vẫn quét)"; fi

echo "== test bảo mật e2e"
if [ -d e2e/security ]; then pnpm -s test:e2e e2e/security --project=desktop || status=1; fi

[ $status = 0 ] && echo "KẾT QUẢ: sạch" || echo "KẾT QUẢ: có phát hiện, xem ở trên"
exit $status
