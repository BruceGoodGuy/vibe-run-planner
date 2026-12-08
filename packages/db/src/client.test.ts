import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  chunkRows,
  D1_MAX_BOUND_PARAMS,
  isForeignKeyViolation,
  isUniqueViolation,
  parseJson,
} from './client';
import { laps, recoveryCodes } from './schema';

describe('chunkRows', () => {
  it('mỗi nhóm không vượt giới hạn tham số của D1', () => {
    const rows = Array.from({ length: 43 }, (_, i) => i);
    const parts = chunkRows(laps, rows);
    const perRow = 9; // số cột của laps
    expect(parts.flat()).toEqual(rows);
    for (const p of parts) expect(p.length * perRow).toBeLessThanOrEqual(D1_MAX_BOUND_PARAMS);
    expect(parts[0]).toHaveLength(11);
  });

  it('không có dòng thì không có nhóm', () => {
    expect(chunkRows(recoveryCodes, [])).toEqual([]);
  });
});

describe('nhận diện lỗi SQLite', () => {
  it('UNIQUE và FOREIGN KEY, cả khi nằm trong cause', () => {
    const wrapped = new Error('D1_ERROR', {
      cause: new Error('UNIQUE constraint failed: activities.id'),
    });
    expect(isUniqueViolation(wrapped)).toBe(true);
    expect(isUniqueViolation(new Error('FOREIGN KEY constraint failed'))).toBe(false);
    expect(isForeignKeyViolation(new Error('FOREIGN KEY constraint failed'))).toBe(true);
    expect(isForeignKeyViolation('FOREIGN KEY constraint failed')).toBe(false);
  });
});

describe('parseJson', () => {
  const schema = z.object({ a: z.number() });
  it('JSON hỏng hoặc sai schema thì corrupt_row', () => {
    expect(parseJson(schema, '{"a":1}')).toEqual({ ok: true, value: { a: 1 } });
    expect(parseJson(schema, '{not')).toEqual({ ok: false, error: 'corrupt_row' });
    expect(parseJson(schema, '{"a":"x"}')).toEqual({ ok: false, error: 'corrupt_row' });
  });
});
