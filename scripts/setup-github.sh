#!/usr/bin/env bash
# Cấu hình GitHub cho CI/CD (T04). Penn tự chạy một lần; Claude không chạy vì có nhập token.
# Cần: gh đã đăng nhập (quyền admin repo), repo đã có remote trên GitHub.
#
# Thứ tự có chủ đích: siết Actions → bảo vệ main → environment "production" cần duyệt → APP_URL → secret.
# Secret là secret CỦA ENVIRONMENT production (không phải secret mức repo): chỉ job khai
# `environment: production`, chạy từ nhánh được bảo vệ và đã được Penn duyệt, mới đọc được.
set -euo pipefail
command -v gh >/dev/null || { echo "Cần GitHub CLI: https://cli.github.com"; exit 1; }
REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner)
ME=$(gh api user -q .login)
ME_ID=$(gh api "users/$ME" -q .id)
APP_URL_DEFAULT="https://vibe-run-planner.khoauth.workers.dev"
GITHUB_ACTIONS_APP_ID=15368 # app "GitHub Actions": status check chỉ được tính khi do Actions tạo
echo "Repo: $REPO"

# 1. Actions: bắt buộc ghim action theo SHA; workflow từ PR của mọi người ngoài đều cần duyệt.
gh api -X PUT "repos/$REPO/actions/permissions" --input - >/dev/null <<'JSON'
{"enabled":true,"allowed_actions":"all","sha_pinning_required":true}
JSON
gh api -X PUT "repos/$REPO/actions/permissions/fork-pr-contributor-approval" --input - >/dev/null <<'JSON'
{"approval_policy":"all_external_contributors"}
JSON
echo "✓ Actions: bắt buộc ghim SHA, PR từ người ngoài cần duyệt mới chạy."

# 2. Bảo vệ nhánh main: cần check, e2e, security xanh (do GitHub Actions tạo).
gh api -X PUT "repos/$REPO/branches/main/protection" --input - >/dev/null <<JSON
{"required_status_checks":{"strict":true,"checks":[{"context":"check","app_id":$GITHUB_ACTIONS_APP_ID},{"context":"e2e","app_id":$GITHUB_ACTIONS_APP_ID},{"context":"security","app_id":$GITHUB_ACTIONS_APP_ID}]},"enforce_admins":false,"required_pull_request_reviews":null,"restrictions":null,"allow_force_pushes":false,"allow_deletions":false}
JSON
echo "✓ Đã bảo vệ nhánh main (cần check, e2e, security xanh; cấm force push và xoá)."

# 3. Environment production: Penn duyệt mỗi lần deploy, chỉ nhánh được bảo vệ (main) được deploy.
gh api -X PUT "repos/$REPO/environments/production" --input - >/dev/null <<JSON
{"reviewers":[{"type":"User","id":$ME_ID}],"prevent_self_review":false,"deployment_branch_policy":{"protected_branches":true,"custom_branch_policies":false}}
JSON
RULES=$(gh api "repos/$REPO/environments/production" -q '.protection_rules | map(.type) | join(",")')
case "$RULES" in
  *required_reviewers*) echo "✓ Environment 'production' cần $ME duyệt ($RULES)." ;;
  *) echo "✗ Environment 'production' chưa có bước duyệt ($RULES). Dừng, không đặt secret."; exit 1 ;;
esac

# 4. URL app cho smoke test sau deploy (không phải secret).
read -rp "URL app [$APP_URL_DEFAULT]: " APP_URL
gh variable set APP_URL --body "${APP_URL:-$APP_URL_DEFAULT}" --repo "$REPO"
echo "✓ Đã đặt biến APP_URL."

# 5. Secret Cloudflare, chỉ trong environment production. Token đi qua stdin, không nằm trên dòng lệnh.
cat <<'TXT'
Tạo Cloudflare API token tại https://dash.cloudflare.com/profile/api-tokens → "Create Custom Token":
  - Quyền: Account · Workers Scripts · Edit; Account · D1 · Edit
  - Account Resources: chỉ account của app
  - TTL: đặt ngày hết hạn (ví dụ 1 năm), nhớ thay trước khi hết hạn
(Không dùng template "Edit Cloudflare Workers": rộng hơn mức cần.)
Dán token (không hiện trên màn hình):
TXT
read -rs CF_TOKEN; echo
[ -n "$CF_TOKEN" ] || { echo "✗ Token rỗng. Dừng."; exit 1; }
read -rp "Cloudflare Account ID: " CF_ACCOUNT
[ -n "$CF_ACCOUNT" ] || { echo "✗ Account ID rỗng. Dừng."; exit 1; }
printf '%s' "$CF_TOKEN" | gh secret set CLOUDFLARE_API_TOKEN --env production --repo "$REPO"
printf '%s' "$CF_ACCOUNT" | gh secret set CLOUDFLARE_ACCOUNT_ID --env production --repo "$REPO"
unset CF_TOKEN CF_ACCOUNT

# Secret mức repo trùng tên sẽ cho mọi workflow đọc được mà không cần duyệt: xoá nếu có.
for name in CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID; do
  if gh api "repos/$REPO/actions/secrets/$name" >/dev/null 2>&1; then
    gh secret delete "$name" --repo "$REPO"
    echo "✓ Đã xoá secret mức repo $name (chỉ giữ bản trong environment production)."
  fi
done
# Kiểm lại (lỗi mạng/quyền ở trên có thể bị hiểu nhầm là "không có secret").
LEFT=$(gh api "repos/$REPO/actions/secrets" -q '[.secrets[].name | select(startswith("CLOUDFLARE_"))] | length')
if [ "$LEFT" != "0" ]; then
  echo "✗ Vẫn còn $LEFT secret CLOUDFLARE_* mức repo. Xoá tay: gh secret delete <tên> --repo $REPO"
  exit 1
fi
echo "✓ Đã đặt secret cho environment production. Deploy chỉ chạy qua .github/workflows/deploy.yml sau khi $ME duyệt."
