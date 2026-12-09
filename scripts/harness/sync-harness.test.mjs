import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  agentToToml,
  diffPlan as diffIssues,
  isDeletable,
  parseFrontmatter,
  planSync,
  skillToCodex,
} from './lib.mjs';

const diffPlan = (root, plan) => diffIssues(root, plan).map((i) => i.message);

const dirs = [];
function tree(files) {
  const root = mkdtempSync(join(tmpdir(), 'harness-'));
  dirs.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}
const write = (root, plan) => {
  for (const [path, content] of plan) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
};
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const SKILL =
  '---\nname: task\ndescription: Làm task.\ndisable-model-invocation: true\nargument-hint: "[ID]"\n---\n\nThân $ARGUMENTS\n';
const AGENT =
  '---\nname: planner\ndescription: "Lập plan"\ntools: Read, Glob, Grep\nmodel: inherit\npermissionMode: plan\n---\n\nBạn là "kiến trúc sư".\n';

describe('parseFrontmatter', () => {
  it('đọc chuỗi thường, có nháy và khối `>` nhiều dòng; CRLF như LF', () => {
    const { data, body } = parseFrontmatter(
      '---\r\nname: x\r\ndescription: >\r\n  dòng một\r\n  dòng hai\r\nhint: "a: b"\r\n---\r\nthân\r\n',
    );
    expect(data.name.value).toBe('x');
    expect(data.description.value).toBe('dòng một dòng hai');
    expect(data.description.raw).toBe('description: >\n  dòng một\n  dòng hai');
    expect(data.hint.value).toBe('a: b');
    expect(body).toBe('thân\n');
  });
});

describe('skillToCodex', () => {
  it('chỉ giữ name/description; khoá riêng của Claude thành ghi chú cho Codex', () => {
    const out = skillToCodex(SKILL);
    expect(out.startsWith('---\nname: task\ndescription: Làm task.\n---\n')).toBe(true);
    expect(out).not.toContain('disable-model-invocation');
    expect(out).toContain('Chỉ chạy khi Penn gọi tên skill này');
    expect(out).toContain('Đối số (`$ARGUMENTS`): `[ID]`');
    expect(out.endsWith('\nThân $ARGUMENTS\n')).toBe(true);
  });

  it('context: fork + agent → giao cho subagent', () => {
    const out = skillToCodex(
      '---\nname: s\ndescription: d\ncontext: fork\nagent: security-reviewer\n---\nx\n',
    );
    expect(out).toContain(
      'Giao toàn bộ việc này cho subagent `security-reviewer` (`.codex/agents/security-reviewer.toml`)',
    );
  });

  it('khoá lạ hoặc thiếu description thì báo lỗi, không âm thầm bỏ', () => {
    expect(() =>
      skillToCodex('---\nname: s\ndescription: d\nallowed-tools: Bash\n---\nx\n'),
    ).toThrow(/allowed-tools/);
    expect(() => skillToCodex('---\nname: s\n---\nx\n')).toThrow(/description/);
  });
});

describe('agentToToml', () => {
  it('name/description/developer_instructions; agent không có Write/Edit thì dặn chỉ đọc', () => {
    const out = agentToToml(AGENT, 'planner');
    expect(out).toContain('name = "planner"');
    expect(out).toContain('description = "Lập plan"');
    expect(out).toContain(
      'developer_instructions = """\nChỉ đọc, không sửa file.\n\nBạn là "kiến trúc sư".\n"""',
    );
    expect(out).not.toMatch(/^(tools|model|permissionMode)\s*=/m);
  });

  it('escape `\\`, `"` và `"""`; skills → đọc skill tương ứng', () => {
    const out = agentToToml(
      '---\nname: a\ndescription: có "nháy" và \\\ntools: Read, Edit\nskills: athletic-telemetry-ui\n---\nx """ y \\n\n',
      'a',
    );
    expect(out).toContain('description = "có \\"nháy\\" và \\\\"');
    expect(out).toContain('x ""\\" y \\\\n');
    expect(out).toContain('Trước khi làm, đọc `.agents/skills/athletic-telemetry-ui/SKILL.md`.');
    expect(out).not.toContain('Chỉ đọc');
  });
});

describe('planSync + diffPlan (--check)', () => {
  const source = () =>
    tree({
      '.claude/skills/task/SKILL.md': SKILL,
      '.claude/skills/task/ref.md': 'tham khảo\r\n',
      '.claude/agents/planner.md': AGENT,
      'AGENTS.md': '# Luật\n',
    });

  it('khớp thì không có vấn đề', () => {
    const root = source();
    const plan = planSync(root);
    expect([...plan.keys()].sort()).toEqual([
      '.agents/skills/task/SKILL.md',
      '.agents/skills/task/ref.md',
      '.codex/agents/planner.toml',
    ]);
    write(root, plan);
    expect(diffPlan(root, plan)).toEqual([]);
  });

  it('sửa nguồn mà chưa sync thì báo "khác nguồn"', () => {
    const root = source();
    write(root, planSync(root));
    writeFileSync(join(root, '.claude/skills/task/SKILL.md'), SKILL.replace('Thân', 'Thân mới'));
    expect(diffPlan(root, planSync(root))).toEqual(['khác nguồn: .agents/skills/task/SKILL.md']);
  });

  it('xoá nguồn thì báo "thừa"; xoá file sinh ra thì báo "thiếu"', () => {
    const root = source();
    write(root, planSync(root));
    unlinkSync(join(root, '.claude/agents/planner.md'));
    unlinkSync(join(root, '.agents/skills/task/ref.md'));
    expect(diffPlan(root, planSync(root)).sort()).toEqual([
      'thiếu: .agents/skills/task/ref.md',
      'thừa (không có nguồn trong .claude/): .codex/agents/planner.toml',
    ]);
  });

  it('bắt chữ `.Codex/`, luật push cũ và đường dẫn tuyệt đối, kể cả trong AGENTS.md', () => {
    const root = source();
    writeFileSync(join(root, '.claude/skills/task/ref.md'), 'xem .Codex/hooks\n');
    writeFileSync(
      join(root, 'AGENTS.md'),
      '- push;\nchạy ở C:\\Users\\ai\\repo và /home/ai/repo\n',
    );
    const plan = planSync(root);
    write(root, plan);
    const issues = diffPlan(root, plan);
    expect(issues).toContain('.agents/skills/task/ref.md: chữ `.Codex/` (sao chép máy móc)');
    expect(issues).toContain('AGENTS.md: luật push cũ ("push;" không kèm ngoại lệ nhánh task/*)');
    expect(issues).toContain('AGENTS.md: đường dẫn tuyệt đối Windows');
    expect(issues).toContain('AGENTS.md: đường dẫn tuyệt đối Unix');
  });
});

describe('isDeletable (sync chỉ xoá file trong thư mục sinh ra)', () => {
  it('trong .agents/skills hoặc .codex/agents thì được; ra ngoài hoặc dùng `..` thì không', () => {
    const root = tree({});
    expect(isDeletable(root, '.agents/skills/x/SKILL.md')).toBe(true);
    expect(isDeletable(root, '.codex/agents/a.toml')).toBe(true);
    expect(isDeletable(root, 'package.json')).toBe(false);
    expect(isDeletable(root, '.agents/skills/../../package.json')).toBe(false);
    expect(isDeletable(root, '.agents/skills')).toBe(false);
    expect(isDeletable(root, '.codex/hooks.json')).toBe(false);
  });
});

describe('agentToToml: ký tự điều khiển', () => {
  it('escape ký tự điều khiển trong chuỗi nhiều dòng (TOML chỉ cho tab và LF)', () => {
    const out = agentToToml('---\nname: a\ndescription: d\n---\na\u0007b\tc\n', 'a');
    // BEL thành chuỗi escape `\u0007` (gạch chéo thật trong file TOML); tab giữ nguyên.
    expect(out).toContain(`a${'\\'}u0007b\tc`);
    expect(out).not.toContain('\u0007');
  });
});
