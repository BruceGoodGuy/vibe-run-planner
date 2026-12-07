/** Log JSON một dòng, luôn có `requestId` (ARCHITECTURE §6). Không ghi token, cookie, secret. */
export interface Logger {
  info(event: string, fields?: Record<string, unknown>): void;
  warn(event: string, fields?: Record<string, unknown>): void;
  error(event: string, fields?: Record<string, unknown>): void;
}

const SENSITIVE_KEY =
  /token|secret|passw|cookie|authori[sz]ation|session|api[-_]?key|private|credential|signature/i;
const MAX_DEPTH = 5;
export const REDACTED = '[đã che]';

/**
 * Trả bản sao đã che mọi giá trị có tên khoá nhạy cảm (đệ quy, sâu tối đa 5 tầng).
 * Không sửa đối tượng gốc. Kiểu không phải JSON thuần (hàm, symbol) bị bỏ.
 */
export function redact(value: unknown, depth = 0): unknown {
  if (value === null || typeof value !== 'object') {
    return typeof value === 'function' || typeof value === 'symbol' ? undefined : value;
  }
  if (depth >= MAX_DEPTH) return '[quá sâu]';
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  if (value instanceof Error) return { name: value.name };
  const out: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value)) {
    out[key] = SENSITIVE_KEY.test(key) ? REDACTED : redact(inner, depth + 1);
  }
  return out;
}

type Sink = (line: string) => void;

export function createLogger(requestId: string, sink: Sink = (line) => console.log(line)): Logger {
  const write =
    (level: 'info' | 'warn' | 'error') =>
    (event: string, fields: Record<string, unknown> = {}) => {
      const safe = redact(fields) as Record<string, unknown>;
      sink(JSON.stringify({ ...safe, level, event, requestId }));
    };
  return { info: write('info'), warn: write('warn'), error: write('error') };
}
