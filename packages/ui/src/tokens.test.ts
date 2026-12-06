// @vitest-environment node
/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const read = (path: string) => readFileSync(join(repoRoot, path), 'utf8');

const tokensCss = read('packages/ui/src/styles/tokens.css');
const designMd = read('docs/DESIGN.md');

const HEX = /#[0-9a-fA-F]{6}\b/g;
const RAW_COLOR =
  /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color-mix)\(|(?<![-\w])(?:white|black|red|blue|green|yellow|gray|grey|orange|purple)\b(?=\s*[;,)])/i;

/** Lớp mờ được duyệt (T02, Penn duyệt): mọi rgba trong tokens.css phải nằm trong danh sách này. */
const APPROVED_ALPHA = [
  'rgba(255, 255, 255, 0.88)',
  'rgba(255, 255, 255, 0.15)',
  'rgba(255, 255, 255, 0.24)',
  'rgba(255, 255, 255, 0.55)',
  'rgba(17, 19, 24, 0.045)',
  'rgba(246, 248, 251, 0.94)',
  'rgba(0, 56, 255, 0.04)',
  'rgba(0, 56, 255, 0.06)',
];

function hexSet(text: string): Set<string> {
  return new Set([...text.matchAll(HEX)].map((m) => m[0].toUpperCase()));
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function designPalette(): Set<string> {
  const start = designMd.indexOf('## 1.');
  const end = designMd.indexOf('## 2.');
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return hexSet(designMd.slice(start, end));
}

function cssFiles(dir: string): string[] {
  return readdirSync(join(repoRoot, dir), { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.css'))
    .map((entry) => relative(repoRoot, join(entry.parentPath, entry.name)).replaceAll('\\', '/'));
}

describe('token màu', () => {
  it('tập hex trong tokens.css đúng bằng bảng màu DESIGN.md §1', () => {
    const tokens = hexSet(stripComments(tokensCss));
    expect([...tokens].sort()).toEqual([...designPalette()].sort());
  });

  it('mọi lớp mờ rgba đều nằm trong danh sách đã duyệt', () => {
    const alphas = [...stripComments(tokensCss).matchAll(/rgba\([^)]*\)/g)].map((m) => m[0]);
    expect(alphas.length).toBeGreaterThan(0);
    for (const alpha of alphas) expect(APPROVED_ALPHA).toContain(alpha);
  });

  it('chữ trên nền cobalt có độ mờ từ 0,88 trở lên (DESIGN.md §1)', () => {
    const match = /--color-on-cobalt:\s*rgba\(255, 255, 255, ([\d.]+)\)/.exec(tokensCss);
    expect(Number(match?.[1])).toBeGreaterThanOrEqual(0.88);
  });

  it('bảng màu mặc định của Tailwind bị xoá', () => {
    expect(stripComments(tokensCss)).toMatch(/--color-\*:\s*initial;/);
  });

  it('ngoài tokens.css, không file CSS nào viết màu trực tiếp', () => {
    const files = [...cssFiles('packages/ui/src'), ...cssFiles('apps/app/src/web')].filter(
      (file) => !file.endsWith('/tokens.css'),
    );
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.flatMap((file) =>
      stripComments(read(file))
        .split('\n')
        .map((line, i) => ({ file, line: i + 1, text: line.trim() }))
        .filter(({ text }) => RAW_COLOR.test(text)),
    );
    expect(offenders).toEqual([]);
  });
});
