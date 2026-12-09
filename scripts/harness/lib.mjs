// Logic thuần của scripts/sync-harness.mjs (T34): sinh lớp vỏ Codex từ nguồn trong .claude/.
// Chỉ dùng thư viện có sẵn của Node. Mọi hàm nhận thư mục gốc qua tham số để test trên cây tạm.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

const toLf = (s) => s.replace(/\r\n?/g, '\n');
const posix = (p) => p.split(sep).join('/');

const SKILL_KEYS = new Set([
  'name',
  'description',
  'disable-model-invocation',
  'argument-hint',
  'context',
  'agent',
]);
const AGENT_KEYS = new Set(['name', 'description', 'tools', 'model', 'permissionMode', 'skills']);

const unquote = (v) => {
  const t = v.trim();
  if (t.length >= 2 && ((t[0] === '"' && t.endsWith('"')) || (t[0] === "'" && t.endsWith("'"))))
    return t.slice(1, -1);
  return t;
};

/**
 * Frontmatter YAML tối giản đủ cho harness: `key: value`, chuỗi có nháy, và khối `>`/`|` (các dòng
 * thụt lề phía sau). Trả cả dòng gốc (`raw`) để chép nguyên khi không cần đổi.
 */
export function parseFrontmatter(text) {
  const src = toLf(text);
  if (!src.startsWith('---\n')) return { data: {}, body: src };
  const end = src.indexOf('\n---\n', 3);
  if (end === -1) throw new Error('frontmatter không đóng bằng ---');
  const lines = src.slice(4, end).split('\n');
  const body = src.slice(end + 5);
  const data = {};
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') continue;
    const m = /^([A-Za-z][\w-]*):(.*)$/.exec(line);
    if (!m) throw new Error(`dòng frontmatter không hiểu được: ${line}`);
    const [, key, rest] = m;
    const raw = [line];
    let value = rest.trim();
    if (value === '>' || value === '|' || value === '>-' || value === '|-') {
      const block = [];
      while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) {
        raw.push(lines[++i]);
        block.push(lines[i].trim());
      }
      value = value.startsWith('>') ? block.join(' ') : block.join('\n');
    } else {
      value = unquote(value);
    }
    data[key] = { value, raw: raw.join('\n') };
  }
  return { data, body };
}

function requireKeys(data, allowed, what) {
  const unknown = Object.keys(data).filter((k) => !allowed.has(k));
  if (unknown.length)
    throw new Error(
      `${what}: khoá frontmatter chưa hỗ trợ: ${unknown.join(', ')} (cập nhật scripts/harness/lib.mjs)`,
    );
  for (const k of ['name', 'description'])
    if (!data[k]) throw new Error(`${what}: thiếu khoá ${k}`);
}

/** SKILL.md của Claude → bản cho Codex: frontmatter chỉ giữ name/description; khoá riêng của Claude thành ghi chú. */
export function skillToCodex(text, what = 'skill') {
  const { data, body } = parseFrontmatter(text);
  requireKeys(data, SKILL_KEYS, what);
  const notes = [];
  if (data['disable-model-invocation']?.value === 'true')
    notes.push('Chỉ chạy khi Penn gọi tên skill này, không tự kích hoạt.');
  if (data['argument-hint']) {
    notes.push(
      `Đối số (\`$ARGUMENTS\`): \`${data['argument-hint'].value}\`. Lấy từ tin nhắn của Penn; không có thì coi là rỗng.`,
    );
  }
  if (data.context?.value === 'fork' && data.agent) {
    notes.push(
      `Giao toàn bộ việc này cho subagent \`${data.agent.value}\` (\`.codex/agents/${data.agent.value}.toml\`).`,
    );
  }
  const head = `---\n${data.name.raw}\n${data.description.raw}\n---\n`;
  const note = notes.length
    ? `\n> **Ghi chú cho Codex** (sinh từ frontmatter của Claude Code):\n${notes.map((n) => `> - ${n}`).join('\n')}\n`
    : '';
  return head + note + body;
}

// Chuỗi cơ bản của TOML: escape `\`, `"` và ký tự điều khiển (mã < 0x20 và 0x7f).
const tomlBasic = (s) =>
  `"${[...s]
    .map((c) => {
      const code = c.charCodeAt(0);
      if (c === '\\') return '\\\\';
      if (c === '"') return '\\"';
      if (code < 0x20 || code === 0x7f) return `\\u${code.toString(16).padStart(4, '0')}`;
      return c;
    })
    .join('')}"`;

// Chuỗi nhiều dòng của TOML: escape `\`, không để lọt `"""`, và ký tự điều khiển (TOML chỉ cho tab, LF).
const tomlMultiline = (s) =>
  `"""\n${[...s.replace(/\\/g, '\\\\').replace(/"""/g, '""\\"')]
    .map((c) => {
      const code = c.charCodeAt(0);
      const control = (code < 0x20 && c !== '\n' && c !== '\t') || code === 0x7f;
      return control ? `\\u${code.toString(16).padStart(4, '0')}` : c;
    })
    .join('')}"""`;

/** Agent `.md` của Claude → `.toml` cho Codex. `tools`/`model`/`permissionMode` để T35 ánh xạ quyền. */
export function agentToToml(text, file = 'agent') {
  const { data, body } = parseFrontmatter(text);
  requireKeys(data, AGENT_KEYS, file);
  const prefix = [];
  const tools = data.tools?.value.split(',').map((t) => t.trim());
  if (tools && !tools.some((t) => /^(Write|Edit|MultiEdit|NotebookEdit)$/.test(t)))
    prefix.push('Chỉ đọc, không sửa file.');
  if (data.skills) {
    for (const s of data.skills.value
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)) {
      prefix.push(`Trước khi làm, đọc \`.agents/skills/${s}/SKILL.md\`.`);
    }
  }
  const instructions = (prefix.length ? `${prefix.join('\n')}\n\n` : '') + body.replace(/^\n+/, '');
  return [
    `# Sinh tự động bởi scripts/sync-harness.mjs từ .claude/agents/${file}.md. Không sửa tay: sửa nguồn rồi chạy pnpm harness:sync.`,
    `name = ${tomlBasic(data.name.value)}`,
    `description = ${tomlBasic(data.description.value)}`,
    `developer_instructions = ${tomlMultiline(instructions)}`,
    '',
  ].join('\n');
}

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

/** Toàn bộ cây đích: đường dẫn (posix, tính từ gốc) → nội dung. */
export function planSync(root) {
  const plan = new Map();
  const skillsDir = join(root, '.claude/skills');
  for (const file of walk(skillsDir)) {
    const rel = posix(relative(skillsDir, file));
    const content = readFileSync(file, 'utf8');
    plan.set(
      `.agents/skills/${rel}`,
      rel.endsWith('/SKILL.md') ? skillToCodex(content, rel) : toLf(content),
    );
  }
  const agentsDir = join(root, '.claude/agents');
  for (const file of walk(agentsDir).filter((f) => f.endsWith('.md'))) {
    const name = posix(relative(agentsDir, file)).replace(/\.md$/, '');
    plan.set(`.codex/agents/${name}.toml`, agentToToml(readFileSync(file, 'utf8'), name));
  }
  return plan;
}

/** Chữ không được có trong file harness được commit (T34 tiêu chí 2 và 5). */
const FORBIDDEN = [
  { re: /\.Codex\//, why: 'chữ `.Codex/` (sao chép máy móc)' },
  { re: /^\s*- push;\s*$/m, why: 'luật push cũ ("push;" không kèm ngoại lệ nhánh task/*)' },
  { re: /[A-Za-z]:[\\/]+Users[\\/]/, why: 'đường dẫn tuyệt đối Windows' },
  { re: /(^|[\s"'(`])\/(Users|home)\/[^/\s]/m, why: 'đường dẫn tuyệt đối Unix' },
];

export function lintContent(path, content) {
  return FORBIDDEN.filter((f) => f.re.test(content)).map((f) => ({
    kind: 'lint',
    path,
    message: `${path}: ${f.why}`,
  }));
}

/** Thư mục chỉ chứa file sinh ra: sync chỉ được xoá file trong đây. */
export const GENERATED_DIRS = ['.agents/skills', '.codex/agents'];

/** File harness viết tay, cũng phải qua lint (không đường dẫn tuyệt đối, không luật cũ). */
const LINTED_DOCS = [
  'AGENTS.md',
  'CLAUDE.md',
  'docs/AGENT-NOTES.md',
  'docs/HANDOFF.template.md',
  '.codex/hooks.json',
];

/**
 * So cây đích với đĩa. Trả danh sách vấn đề `{ kind, path, message }` (rỗng là khớp);
 * `kind` là `missing` | `changed` | `extra` | `lint`.
 */
export function diffPlan(root, plan) {
  const issues = [];
  for (const [path, want] of plan) {
    const abs = join(root, path);
    if (!existsSync(abs)) issues.push({ kind: 'missing', path, message: `thiếu: ${path}` });
    else if (toLf(readFileSync(abs, 'utf8')) !== want)
      issues.push({ kind: 'changed', path, message: `khác nguồn: ${path}` });
    issues.push(...lintContent(path, want));
  }
  for (const dir of GENERATED_DIRS) {
    for (const file of walk(join(root, dir))) {
      const rel = posix(relative(root, file));
      if (!plan.has(rel))
        issues.push({
          kind: 'extra',
          path: rel,
          message: `thừa (không có nguồn trong .claude/): ${rel}`,
        });
    }
  }
  for (const doc of LINTED_DOCS) {
    const abs = join(root, doc);
    if (existsSync(abs) && statSync(abs).isFile())
      issues.push(...lintContent(doc, readFileSync(abs, 'utf8')));
  }
  return issues;
}

/** File thừa chỉ được xoá khi nằm hẳn trong một thư mục sinh ra (không thoát ra ngoài bằng `..`). */
export function isDeletable(root, rel) {
  const abs = resolve(root, rel);
  return GENERATED_DIRS.some((dir) => {
    const base = resolve(root, dir);
    const inside = relative(base, abs);
    return inside !== '' && !inside.startsWith('..') && !isAbsolute(inside);
  });
}
