#!/usr/bin/env bash
# Cài môi trường cho Run Planner. Chạy lại bao nhiêu lần cũng được.
# Dùng: ./scripts/bootstrap.sh
set -euo pipefail
cd "$(dirname "$0")/.."

ok()   { printf '  \033[32m✓\033[0m %s\n' "$1"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$1"; }
fail() { printf '  \033[31m✗\033[0m %s\n' "$1"; exit 1; }
has()  { command -v "$1" >/dev/null 2>&1; }

echo "1) Kiểm tra công cụ"
has node || fail "Cần Node.js 22 trở lên: https://nodejs.org"
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
[ "$NODE_MAJOR" -ge 22 ] || fail "Node $NODE_MAJOR quá cũ, cần 22 trở lên"
ok "Node $(node -v)"
has git || fail "Cần git"
ok "git"
if ! has pnpm; then corepack enable >/dev/null 2>&1 || true; fi
has pnpm || fail "Không bật được pnpm. Chạy: corepack enable"
ok "pnpm $(pnpm -v)"
has claude || warn "Chưa thấy Claude Code (lệnh 'claude'). Cài theo https://code.claude.com/docs"
if has gh; then
  gh auth status >/dev/null 2>&1 && ok "GitHub CLI đã đăng nhập" || warn "Chạy 'gh auth login' một lần"
else
  warn "Chưa có GitHub CLI (gh). Cài: https://cli.github.com (cần để mở PR)"
fi
if has gitleaks; then ok "gitleaks"; else
  if has brew; then brew install gitleaks >/dev/null && ok "Đã cài gitleaks"; else warn "Chưa có gitleaks (chỉ ảnh hưởng quét local; CI vẫn quét)"; fi
fi

echo "2) Git"
[ -d .git ] || { git init -q -b main && ok "Đã git init (nhánh main)"; }
grep -qxF '.dev.vars' .gitignore 2>/dev/null || printf '%s\n' '.dev.vars' '.env' '.env.local' 'node_modules/' 'dist/' '.wrangler/' 'playwright-report/' 'test-results/' '.claude/settings.local.json' >> .gitignore
ok ".gitignore có các file secret"

echo "3) Dependency"
if [ -f package.json ]; then
  pnpm install
  ok "Đã cài dependency"
  pnpm exec playwright install --with-deps chromium webkit && ok "Trình duyệt Playwright (Chromium, WebKit)"
  if [ -f lefthook.yml ] && [ -x node_modules/.bin/lefthook ]; then pnpm exec lefthook install && ok "Git hooks (lefthook)"; fi
  if [ -f apps/app/.dev.vars.example ] && [ ! -f apps/app/.dev.vars ]; then
    cp apps/app/.dev.vars.example apps/app/.dev.vars
    warn "Đã tạo apps/app/.dev.vars từ mẫu. Mở file và điền giá trị (Claude không đọc file này)."
  fi
  # e2e chạy Worker với CLOUDFLARE_ENV=test; file này ưu tiên hơn .dev.vars (T05).
  if [ -f apps/app/.dev.vars.test.example ] && [ ! -f apps/app/.dev.vars.test ]; then
    cp apps/app/.dev.vars.test.example apps/app/.dev.vars.test
    ok "Đã tạo apps/app/.dev.vars.test cho e2e (ENV=test)"
  fi
  if [ -d apps/app/migrations ]; then
    (cd apps/app && pnpm exec wrangler d1 migrations apply DB --local) && ok "D1 local đã cập nhật"
  fi
else
  warn "Chưa có package.json. Mở Claude Code và gõ: /task T01"
fi

echo "4) Cloudflare"
if [ -f package.json ] && pnpm exec wrangler whoami >/dev/null 2>&1; then ok "Wrangler đã đăng nhập"; else warn "Sau T01, chạy một lần: pnpm exec wrangler login"; fi

echo
echo "Xong. Bước tiếp theo:"
echo "  claude          # mở Claude Code trong thư mục này"
echo "  /task           # làm task kế tiếp"
