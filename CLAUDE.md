@AGENTS.md

## Riêng cho Claude Code

- Subagent (`planner`, `security-reviewer`, ...) gọi bằng Agent tool; định nghĩa ở `.claude/agents/`. Skill ở `.claude/skills/`.
- Sửa bất cứ gì trong `.claude/skills/` hoặc `.claude/agents/` thì chạy `pnpm harness:sync` để Codex nhận bản mới.
- Memory riêng của Claude không tới được Codex: điều gì cần nhớ lâu thì ghi vào `docs/AGENT-NOTES.md` (chung) hoặc mục "Ghi chú" của task.
