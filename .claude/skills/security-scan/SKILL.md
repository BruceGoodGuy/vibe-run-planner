---
name: security-scan
description: Quét bảo mật toàn repo Run Planner (gitleaks, osv-scanner, semgrep) và soát thủ công theo docs/SECURITY.md.
disable-model-invocation: true
context: fork
agent: security-reviewer
---

Soát bảo mật **toàn bộ repo** (không chỉ diff): chạy `./scripts/security-scan.sh --full`, rồi đi qua checklist `docs/SECURITY.md` §3 cho mọi route trong `apps/app/src/worker/modules/*/routes.ts`, service worker và prompt AI. Trả về báo cáo theo mẫu của bạn.
