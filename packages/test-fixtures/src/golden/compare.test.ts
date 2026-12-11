import { describe, expect, it } from 'vitest';
import { goldenVerdict } from './compare';

describe('phiên bản golden', () => {
  it.each([
    [8, 'same', 'match'],
    [8, 'different', 'needs_version_bump'],
    [9, 'same', 'needs_update'],
    [9, 'different', 'needs_update'],
    [7, 'same', 'needs_version_bump'],
    [7, 'different', 'needs_version_bump'],
  ] as const)('engine v%i, output %s → %s', (engineVersion, freshText, verdict) => {
    expect(goldenVerdict({ storedVersion: 8, engineVersion, storedText: 'same', freshText })).toBe(
      verdict,
    );
  });
});
