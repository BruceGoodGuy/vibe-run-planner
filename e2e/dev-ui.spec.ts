import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';

/*
 * Trang soát design system /dev/ui (T02). Chỉ có khi `pnpm dev`; bản build không có trang này
 * (scripts/assert-no-dev-ui.cjs kiểm trong `pnpm check`).
 */

type Rgba = readonly [number, number, number, number];

/** Sai số alpha: WebKit và Chromium làm tròn khác nhau (0.88 so với 0.878431). */
const ALPHA_TOLERANCE = 0.005;

function parseCssColor(value: string): Rgba | null {
  const v = value.trim().toLowerCase();
  if (v === 'transparent') return [0, 0, 0, 0];
  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(v);
  if (hex?.[1]) {
    const n = parseInt(hex[1], 16);
    const a = hex[2] ? parseInt(hex[2], 16) / 255 : 1;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
  }
  const fn = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(
    v,
  );
  if (fn?.[1] && fn[2] && fn[3]) {
    const alphaRaw = fn[4];
    const a =
      alphaRaw === undefined
        ? 1
        : alphaRaw.endsWith('%')
          ? parseFloat(alphaRaw) / 100
          : parseFloat(alphaRaw);
    return [Math.round(+fn[1]), Math.round(+fn[2]), Math.round(+fn[3]), a];
  }
  return null;
}

/** Tập màu sáng được phép, đọc thẳng từ tokens.css. */
function readTokenColors(): Rgba[] {
  const css = readFileSync(
    new URL('../packages/ui/src/styles/tokens.css', import.meta.url),
    'utf8',
  );
  const colors: Rgba[] = [];
  for (const [, token] of css.matchAll(/--color-[\w-]+:\s*([^;]+);/g)) {
    const pair = /^light-dark\((#[\da-f]+|rgba\([^)]*\)),\s*(#[\da-f]+|rgba\([^)]*\))\)$/i.exec(
      token!.trim(),
    );
    if (!pair) throw new Error(`Không đọc được cặp màu token: ${token}`);
    const parsed = parseCssColor(pair[1]!);
    if (!parsed) throw new Error(`Không đọc được màu sáng: ${token}`);
    colors.push(parsed);
  }
  return colors;
}

const tokenColors = readTokenColors();
const allowedColors: Rgba[] = [...tokenColors, [0, 0, 0, 0]];

function isAllowedColor(value: string): boolean {
  const c = parseCssColor(value);
  if (!c) return false;
  // Trong suốt hoàn toàn thì không quan tâm kênh màu.
  if (c[3] <= ALPHA_TOLERANCE) return true;
  return allowedColors.some(
    (t) =>
      t[0] === c[0] && t[1] === c[1] && t[2] === c[2] && Math.abs(t[3] - c[3]) <= ALPHA_TOLERANCE,
  );
}

async function openGallery(page: Page): Promise<void> {
  // Ngày mẫu: thứ Năm 17/12/2026 (docs/TESTING.md).
  await page.clock.setFixedTime(new Date('2026-12-17T07:00:00+07:00'));
  await page.goto('/dev/ui');
  await expect(page.getByRole('heading', { level: 1, name: 'Bộ component' })).toBeVisible();
}

test.describe('Trang /dev/ui (design system)', () => {
  test.use({ colorScheme: 'light' });

  test('tokens.css có màu để so', () => {
    // Bảo vệ test màu bên dưới: nếu parse hỏng thì tập rỗng và mọi màu đều sai, không âm thầm qua.
    expect(tokenColors.length).toBeGreaterThanOrEqual(20);
  });

  test('không có vi phạm axe mức serious/critical', async ({ page }) => {
    await openGallery(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('mọi phần tử bấm được có vùng bấm ít nhất 44 × 44', async ({ page }) => {
    await openGallery(page);
    const targets = await page.evaluate(() => {
      const root = document.querySelector('[data-dev-ui]');
      if (!root) throw new Error('Không thấy [data-dev-ui]');
      const els = root.querySelectorAll<HTMLElement>('button, a[href], input:not([type="hidden"])');
      return Array.from(els)
        .filter((el) => {
          const style = getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          return (
            style.display !== 'none' &&
            style.visibility !== 'hidden' &&
            rect.width > 0 &&
            rect.height > 0 &&
            !el.matches(':disabled')
          );
        })
        .map((el) => {
          const rect = el.getBoundingClientRect();
          const label =
            el.getAttribute('aria-label') ??
            (el instanceof HTMLInputElement
              ? `${el.type}[${el.labels?.[0]?.textContent?.trim() ?? el.value}]`
              : (el.textContent?.trim() ?? ''));
          return { tag: el.tagName.toLowerCase(), label, width: rect.width, height: rect.height };
        });
    });

    // Trang có: back link, 4 button, 1 link nút, 2 link ScheduleRow + 1 nút, 2 radio, 3 ô nhập, 5 tab...
    expect(targets.length).toBeGreaterThanOrEqual(15);
    const tooSmall = targets.filter((t) => t.width < 44 || t.height < 44);
    expect(tooSmall).toEqual([]);
  });

  test('viền focus: cobalt 3px cách 2px, on-tint trên nền cobalt', async ({ page }) => {
    await openGallery(page);
    // Một lần Tab để trình duyệt vào chế độ bàn phím; sau đó focus bằng script vẫn khớp :focus-visible.
    await page.keyboard.press('Tab');

    const primary = page.getByRole('button', { name: 'Đổi theo đề xuất' });
    await primary.focus();
    await expect(primary).toBeFocused();
    const primaryFocus = await primary.evaluate((el) => {
      const s = getComputedStyle(el);
      return {
        focusVisible: el.matches(':focus-visible'),
        style: s.outlineStyle,
        width: s.outlineWidth,
        color: s.outlineColor,
        offset: s.outlineOffset,
      };
    });
    expect(primaryFocus).toEqual({
      focusVisible: true,
      style: 'solid',
      width: '3px',
      color: 'rgb(0, 56, 255)',
      offset: '2px',
    });

    const heroLink = page
      .getByRole('region', { name: 'Bài gốc · threshold' })
      .getByRole('link', { name: 'Chi tiết bài' });
    await heroLink.focus();
    await expect(heroLink).toBeFocused();
    const heroFocus = await heroLink.evaluate((el) => {
      const s = getComputedStyle(el);
      return {
        focusVisible: el.matches(':focus-visible'),
        style: s.outlineStyle,
        width: s.outlineWidth,
        color: s.outlineColor,
        offset: s.outlineOffset,
      };
    });
    expect(heroFocus).toEqual({
      focusVisible: true,
      style: 'solid',
      width: '3px',
      color: 'rgb(255, 255, 255)',
      offset: '2px',
    });
  });

  test('mọi màu hiển thị đều nằm trong token', async ({ page }) => {
    await openGallery(page);
    const samples = await page.evaluate(() => {
      const root = document.querySelector('[data-dev-ui]');
      if (!root) throw new Error('Không thấy [data-dev-ui]');
      const out: { el: string; prop: string; value: string }[] = [];
      const describe = (el: Element, pseudo = ''): string => {
        const cls = el.getAttribute('class');
        const text = el.textContent?.trim().slice(0, 30) ?? '';
        return `<${el.tagName.toLowerCase()}${pseudo}${cls ? ` class="${cls}"` : ''}> "${text}"`;
      };
      const sides = ['top', 'right', 'bottom', 'left'] as const;
      const collectBox = (el: Element, s: CSSStyleDeclaration, pseudo = ''): void => {
        const who = describe(el, pseudo);
        out.push({ el: who, prop: 'color', value: s.color });
        out.push({ el: who, prop: 'background-color', value: s.backgroundColor });
        for (const side of sides) {
          const width = parseFloat(s.getPropertyValue(`border-${side}-width`));
          const style = s.getPropertyValue(`border-${side}-style`);
          // Viền rộng 0 hoặc không vẽ: nhiều trình duyệt trả currentColor, bỏ qua.
          if (width > 0 && style !== 'none' && style !== 'hidden') {
            out.push({
              el: who,
              prop: `border-${side}-color`,
              value: s.getPropertyValue(`border-${side}-color`),
            });
          }
        }
        if (parseFloat(s.outlineWidth) > 0 && s.outlineStyle !== 'none') {
          out.push({ el: who, prop: 'outline-color', value: s.outlineColor });
        }
      };
      for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
        const s = getComputedStyle(el);
        collectBox(el, s);
        for (const pseudo of ['::before', '::after'] as const) {
          const ps = getComputedStyle(el, pseudo);
          if (ps.content !== 'none' && ps.content !== 'normal') collectBox(el, ps, pseudo);
        }
        // fill/stroke chỉ được vẽ trên hình và chữ SVG. Phần tử HTML, <svg> gốc và <g> không tự vẽ
        // nhưng vẫn có fill mặc định là đen (giá trị khởi tạo được kế thừa), nên không tính.
        if (el instanceof SVGGeometryElement || el instanceof SVGTextContentElement) {
          out.push({ el: describe(el), prop: 'fill', value: s.fill });
          out.push({ el: describe(el), prop: 'stroke', value: s.stroke });
        }
      }
      return out;
    });

    expect(samples.length).toBeGreaterThan(100);
    const offToken = samples.filter(
      (s) =>
        !(
          ((s.prop === 'fill' || s.prop === 'stroke') && s.value === 'none') ||
          isAllowedColor(s.value)
        ),
    );
    expect(offToken).toEqual([]);
  });

  test('không tràn ngang ở bề rộng 375 px', async ({ page }) => {
    await openGallery(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await expect.poll(() => page.evaluate(() => document.documentElement.clientWidth)).toBe(375);
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(375);
  });

  test('thanh tab và thanh hành động dính đáy không bị cắt ở 430 × 932', async ({ page }) => {
    await page.setViewportSize({ width: 430, height: 932 });
    await openGallery(page);

    const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
    await expect(nav).toBeInViewport({ ratio: 1 });
    const tabs = nav.getByRole('link');
    await expect(tabs).toHaveCount(5);
    for (const tab of await tabs.all()) {
      await expect(tab).toBeInViewport({ ratio: 1 });
      const box = await tab.boundingBox();
      expect(box).not.toBeNull();
      if (!box) continue;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      // Không bị phần tử khác che ở tâm.
      const hitInside = await tab.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return hit !== null && el.contains(hit);
      });
      expect(hitInside).toBe(true);
    }

    const save = page.getByRole('button', { name: 'Lưu bài tập' });
    await save.scrollIntoViewIfNeeded();
    await expect(save).toBeInViewport({ ratio: 1 });
    const saveBox = await save.boundingBox();
    expect(saveBox).not.toBeNull();
    expect(saveBox?.height).toBeGreaterThanOrEqual(44);
    // Thanh hành động nằm trong khung overflow-hidden: nút phải nằm trọn trong khung, không bị cắt.
    const clip = await save.evaluate((el) => {
      const frame = el.closest('.overflow-hidden');
      if (!frame) return null;
      const b = el.getBoundingClientRect();
      const f = frame.getBoundingClientRect();
      return {
        inside: b.left >= f.left && b.right <= f.right && b.top >= f.top && b.bottom <= f.bottom,
        covered: (() => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return hit === null || !el.contains(hit);
        })(),
      };
    });
    expect(clip).toEqual({ inside: true, covered: false });
  });

  test('font Be Vietnam Pro tự host, không gọi origin khác', async ({ page, baseURL }) => {
    const appOrigin = new URL(baseURL ?? 'http://localhost:5173').origin;
    const requests: string[] = [];
    page.on('request', (req) => requests.push(req.url()));

    await openGallery(page);
    const font = await page.evaluate(async () => {
      await document.fonts.ready;
      return {
        check: document.fonts.check('16px "Be Vietnam Pro"'),
        loadedFaces: Array.from(document.fonts)
          .filter(
            (f) => f.family.replace(/["']/g, '') === 'Be Vietnam Pro' && f.status === 'loaded',
          )
          .map((f) => f.weight),
      };
    });
    expect(font.check).toBe(true);
    // check() trả true cả khi không có face nào khớp; nên kiểm thêm là thật sự đã tải ít nhất một face.
    expect(font.loadedFaces.length).toBeGreaterThan(0);

    const external = requests.filter((url) => {
      const u = new URL(url);
      if (u.protocol === 'data:' || u.protocol === 'blob:') return false;
      return u.origin !== appOrigin;
    });
    expect(external).toEqual([]);
    expect(requests.some((url) => /fonts\.(googleapis|gstatic)\.com/.test(url))).toBe(false);
    expect(requests.some((url) => new URL(url).pathname.startsWith('/fonts/'))).toBe(true);
  });
});
