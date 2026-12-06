#!/usr/bin/env bash
# Đặt secret cho GitHub Actions và tạo environment "production" cần duyệt trước khi deploy.
# Chạy một lần sau T04. Cần: gh đã đăng nhập, repo đã có remote trên GitHub.
set -euo pipefail
command -v gh >/dev/null || { echo "Cần GitHub CLI: https://cli.github.com"; exit 1; }
REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner)
ME=$(gh api user -q .login)
echo "Repo: $REPO"

echo "Tạo Cloudflare API token tại https://dash.cloudflare.com/profile/api-tokens"
echo "(template 'Edit Cloudflare Workers', thêm quyền D1:Edit). Dán token (không hiện trên màn hình):"
read -rs CF_TOKEN; echo
read -rp "Cloudflare Account ID: " CF_ACCOUNT

gh secret set CLOUDFLARE_API_TOKEN --body "$CF_TOKEN" --repo "$REPO"
gh secret set CLOUDFLARE_ACCOUNT_ID --body "$CF_ACCOUNT" --repo "$REPO"
unset CF_TOKEN

ME_ID=$(gh api "users/$ME" -q .id)
gh api -X PUT "repos/$REPO/environments/production" --input - <<JSON >/dev/null
{"reviewers":[{"type":"User","id":$ME_ID}],"deployment_branch_policy":{"protected_branches":true,"custom_branch_policies":false}}
JSON
echo "✓ Đã đặt secret và environment 'production' (cần $ME duyệt mỗi lần deploy)."

gh api -X PUT "repos/$REPO/branches/main/protection" --input - <<'JSON' >/dev/null && echo "✓ Đã bảo vệ nhánh main (cần CI xanh)" || echo "! Chưa bật được bảo vệ nhánh (repo private gói Free có thể không hỗ trợ)"
{"required_status_checks":{"strict":true,"contexts":["check","e2e","security"]},"enforce_admins":false,"required_pull_request_reviews":null,"restrictions":null}
JSON
