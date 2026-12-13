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
const COLOR_CLASS = /\bdark:|(?<![\w-])(?:[a-z]+-)*(?:white|black)(?![\w-])/;
const RAW_COLOR =
  /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color-mix)\(|(?<![-\w])(?:white|black|red|blue|green|yellow|gray|grey|orange|purple)\b(?=\s*[;,)])/i;

/** Mỗi lớp mờ dùng đủ hai chế độ. */
const APPROVED_ALPHA = [
  'rgba(255, 255, 255, 0.88)',
  'rgba(255, 255, 255, 0.15)',
  'rgba(255, 255, 255, 0.24)',
  'rgba(255, 255, 255, 0.55)',
  'rgba(11, 13, 18, 0.88)',
  'rgba(11, 13, 18, 0.15)',
  'rgba(11, 13, 18, 0.24)',
  'rgba(11, 13, 18, 0.55)',
  'rgba(242, 243, 247, 0.92)',
  'rgba(11, 13, 18, 0.92)',
];

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

type ColorPair = [light: string, dark: string];

function colorEntry([, name, light, dark]: RegExpMatchArray): [string, ColorPair] {
  return [name!, [light!.toUpperCase(), dark!.toUpperCase()]];
}

function designPalette(): Record<string, ColorPair> {
  const start = designMd.indexOf('## 1.');
  const end = designMd.indexOf('## 2.');
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return Object.fromEntries<ColorPair>(
    [
      ...designMd
        .slice(start, end)
        .matchAll(/^\| `([\w-]+)` \| [^|]+\| `(#[\da-f]{6})` \| `(#[\da-f]{6})` \|/gim),
    ].map(colorEntry),
  );
}

function sourceFiles(dir: string, extension: string): string[] {
  return readdirSync(join(repoRoot, dir), { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(extension))
    .map((entry) => relative(repoRoot, join(entry.parentPath, entry.name)).replaceAll('\\', '/'));
}

const sources = ['packages/ui/src', 'apps/app/src/web'];
const cssPalette = Object.fromEntries<ColorPair>(
  [
    ...stripComments(tokensCss).matchAll(
      /--color-([\w-]+):\s*light-dark\((#[\da-f]{6}),\s*(#[\da-f]{6})\);/gi,
    ),
  ].map(colorEntry),
);

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

type ContrastPair = [foreground: string, background: string, minimum: number];
const contrastPairs: ContrastPair[] = [
  ...['ink', 'ink-2'].flatMap((foreground) =>
    ['canvas', 'card', 'track', 'subtle'].map((background): ContrastPair => [
      foreground,
      background,
      4.5,
    ]),
  ),
  ...['canvas', 'card', 'data-50'].map((background): ContrastPair => ['cobalt', background, 4.5]),
  ...['cobalt', 'cobalt-hover', 'quality', 'err'].map((background): ContrastPair => [
    'on-tint',
    background,
    4.5,
  ]),
  ...['good', 'warn', 'err'].flatMap((foreground): ContrastPair[] => [
    [foreground, foreground + '-bg', 4.5],
    [foreground, 'card', 4.5],
  ]),
  ['lime-ink', 'lime', 4.5],
  ['lime-ink', 'lime-soft', 4.5],
  ['ink', 'lime', 4.5],
  ['on-hero', 'hero', 4.5],
  ['on-hero-2', 'hero', 4.5],
  ['on-stage', 'stage', 4.5],
  ['on-stage-2', 'stage', 4.5],
  ['stage-accent', 'stage', 3],
  ['on-stage-accent', 'stage-accent', 4.5],
  ['input-border', 'card', 3],
  ['input-border', 'canvas', 3],
];

describe('token màu', () => {
  it('mỗi token có đúng cặp màu sáng và tối từ DESIGN.md §1', () => {
    const design = designPalette();
    expect(Object.keys(design)).toContain('canvas');
    expect(cssPalette).toEqual(design);
    expect([...stripComments(tokensCss).matchAll(HEX)]).toHaveLength(
      Object.keys(design).length * 2,
    );
  });

  it('mọi lớp mờ rgba đều nằm trong danh sách đã duyệt', () => {
    const alphas = [...stripComments(tokensCss).matchAll(/rgba\([^)]*\)/g)].map((m) => m[0]);
    expect(alphas.sort()).toEqual([...APPROVED_ALPHA].sort());
  });

  it('chữ trên nền cobalt có độ mờ từ 0,88 trở lên (DESIGN.md §1)', () => {
    const onCobalt = /--color-on-cobalt:\s*light-dark\(([^;]+)\);/.exec(tokensCss)?.[1] ?? '';
    const alphas = [...onCobalt.matchAll(/rgba\(\d+, \d+, \d+, ([\d.]+)\)/g)];
    expect(alphas).toHaveLength(2);
    for (const [, opacity] of alphas) expect(Number(opacity)).toBeGreaterThanOrEqual(0.88);
  });

  it('bảng màu mặc định của Tailwind bị xoá', () => {
    expect(stripComments(tokensCss)).toMatch(/--color-\*:\s*initial;/);
  });

  it('ngoài tokens.css, không file CSS nào viết màu trực tiếp', () => {
    const files = sources
      .flatMap((dir) => sourceFiles(dir, '.css'))
      .filter((file) => !file.endsWith('/tokens.css'));
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.flatMap((file) =>
      stripComments(read(file))
        .split('\n')
        .map((line, i) => ({ file, line: i + 1, text: line.trim() }))
        .filter(({ text }) => RAW_COLOR.test(text)),
    );
    expect(offenders).toEqual([]);
  });

  it('không dùng class màu white, black hay biến thể dark: trong TSX', () => {
    const files = sources.flatMap((dir) => sourceFiles(dir, '.tsx'));
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.flatMap((file) =>
      read(file)
        .split('\n')
        .flatMap((line, index) => (COLOR_CLASS.test(line) ? [file + ':' + (index + 1)] : [])),
    );
    expect(offenders).toEqual([]);
  });

  for (const [index, mode] of ['sáng', 'tối'].entries()) {
    it.each(contrastPairs)(mode + ': %s trên %s đạt ít nhất %s:1', (fg, bg, minimum) => {
      const foreground = luminance(cssPalette[fg]![index]!);
      const background = luminance(cssPalette[bg]![index]!);
      const ratio =
        (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
      expect(ratio, fg + ' trên ' + bg + ' = ' + ratio.toFixed(3) + ':1').toBeGreaterThanOrEqual(
        minimum,
      );
    });
  }
});
