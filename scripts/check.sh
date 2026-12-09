#!/usr/bin/env bash
# Chạy đủ các kiểm tra như CI, theo thứ tự nhanh trước.
set -euo pipefail
cd "$(dirname "$0")/.."
pnpm -s harness:check
pnpm -s check:binary
pnpm -s typecheck
pnpm -s lint
pnpm -s deps:check
pnpm -s test
if node -e 'process.exit(require("./package.json").scripts?.["test:golden"]?0:1)'; then pnpm -s test:golden; fi
pnpm -s test:e2e
./scripts/security-scan.sh
