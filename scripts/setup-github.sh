#!/usr/bin/env bash
# Cấu hình GitHub cho CI/CD (T04). Penn tự chạy một lần; Claude không chạy vì có nhập token.
# Cần: gh đã đăng nhập (quyền admin repo), repo đã có remote trên GitHub.
#
# Thứ tự có chủ đích: bảo vệ main → environment "production" cần duyệt → biến APP_URL → secret.
# Secret đặt sau cùng, nên không lúc nào có secret mà deploy lại chưa cần duyệt.
set -euo pipefail
command -v gh >/dev/null || { echo "Cần GitHub CLI: https://cli.github.com"; exit 1; }
REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner)
ME=$(gh api user -q .login)
ME_ID=$(gh api "users/$ME" -q .id)
APP_URL_DEFAULT="https://vibe-run-planner.khoauth.workers.dev"
echo "Repo: $REPO"

# 1. Bảo vệ nhánh main: cần CI xanh (tên job trong ci.yml và security.yml).
gh api -X PUT "repos/$REPO/branches/main/protection" --input - >/dev/null <<'JSON'
{"required_status_checks":{"strict":true,"contexts":["check","e2e","security"]},"enforce_admins":false,"required_pull_request_reviews":null,"restrictions":null,"allow_force_pushes":false,"allow_deletions":false}
JSON
echo "✓ Đã bảo vệ nhánh main (cần check, e2e, security xanh; cấm force push và xoá)."

# 2. Environment production: Penn duyệt mỗi lần deploy, chỉ nhánh được bảo vệ (main) được deploy.
gh api -X PUT "repos/$REPO/environments/production" --input - >/dev/null <<JSON
{"reviewers":[{"type":"User","id":$ME_ID}],"prevent_self_review":false,"deployment_branch_policy":{"protected_branches":true,"custom_branch_policies":false}}
JSON
RULES=$(gh api "repos/$REPO/environments/production" -q '.protection_rules | map(.type) | join(",")')
case "$RULES" in
  *required_reviewers*) echo "✓ Environment 'production' cần $ME duyệt ($RULES)." ;;
  *) echo "✗ Environment 'production' chưa có bước duyệt ($RULES). Dừng, không đặt secret."; exit 1 ;;
esac

# 3. URL app cho smoke test sau deploy (không phải secret).
read -rp "URL app [$APP_URL_DEFAULT]: " APP_URL
gh variable set APP_URL --body "${APP_URL:-$APP_URL_DEFAULT}" --repo "$REPO"
echo "✓ Đã đặt biến APP_URL."

# 4. Secret Cloudflare.
echo "Tạo Cloudflare API token tại https://dash.cloudflare.com/profile/api-tokens"
echo "(template 'Edit Cloudflare Workers', thêm quyền D1:Edit). Dán token (không hiện trên màn hình):"
read -rs CF_TOKEN; echo
read -rp "Cloudflare Account ID: " CF_ACCOUNT
gh secret set CLOUDFLARE_API_TOKEN --body "$CF_TOKEN" --repo "$REPO"
gh secret set CLOUDFLARE_ACCOUNT_ID --body "$CF_ACCOUNT" --repo "$REPO"
unset CF_TOKEN CF_ACCOUNT
echo "✓ Đã đặt secret. Deploy chỉ chạy qua .github/workflows/deploy.yml sau khi $ME duyệt."
