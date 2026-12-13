import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { PREVIEW_URL } from './helpers/urls';

const sheetTrigger = 'Mở bảng';
const popoverTrigger = 'Mở popover';
const confirmTrigger = 'Mở xác nhận';
const toastTrigger = 'Hiện thông báo';
const dateTrigger = /^Ngày race/;
const timeTrigger = /^Giờ xuất phát/;
const durationTrigger = /^Thời lượng/;

async function openGallery(page: Page) {
  if (page.viewportSize()?.width === 430) {
    await page.setViewportSize({ width: 430, height: 932 });
  }
  await page.clock.setFixedTime(new Date('2026-12-17T07:00:00+07:00'));
  const response = await page.goto('/dev/ui');
  await expect(page.getByRole('heading', { level: 1, name: 'Bộ component' })).toBeVisible();
  return response;
}

async function openOverlay(
  page: Page,
  name: string | RegExp,
  role: 'dialog' | 'alertdialog' = 'dialog',
) {
  const trigger = page.getByRole('button', { name, exact: typeof name === 'string' });
  await trigger.press('Enter');
  const overlay = page.getByRole(role);
  await expect(overlay).toBeVisible();
  return { trigger, overlay };
}

async function escapeOverlay(page: Page, overlay: Locator, trigger: Locator) {
  await page.keyboard.press('Escape');
  await expect(overlay).toBeHidden();
  await expect(trigger).toBeFocused();
}

async function expectTouchTargets(overlay: Locator) {
  const sizes = await overlay.evaluate((element) =>
    Array.from(element.querySelectorAll('button, a[href], input:not([type="hidden"])'))
      .filter((target) => {
        const bounds = target.getBoundingClientRect();
        return (
          bounds.width > 0 &&
          bounds.height > 0 &&
          getComputedStyle(target).visibility === 'visible' &&
          !target.matches(':disabled')
        );
      })
      .map((target) => {
        const { width, height } = target.getBoundingClientRect();
        return { name: target.getAttribute('aria-label') ?? target.textContent, width, height };
      }),
  );
  expect(sizes.length).toBeGreaterThan(0);
  expect(sizes.filter(({ width, height }) => width < 44 || height < 44)).toEqual([]);
}

async function expectNoHorizontalOverflow(page: Page, overlay?: Locator) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(375);
  if (overlay) {
    await expect
      .poll(() =>
        overlay.evaluate((element) => {
          const { left, right } = element.getBoundingClientRect();
          return left >= 0 && right <= document.documentElement.clientWidth;
        }),
      )
      .toBe(true);
  }
}

async function expectWheelColumn(column: Locator, labels: string[]) {
  await expect
    .poll(() =>
      column.evaluate((element) => {
        const center = (rect: DOMRect) => rect.top + rect.height / 2;
        const wheel = element.closest('.rp-wheel')!;
        const band = wheel.querySelector('.rp-wheel-band')!.getBoundingClientRect();
        const axis = center(band);
        const viewport = element.getBoundingClientRect();
        const measured = Array.from(element.querySelectorAll('.rp-wheel-row'))
          .map((row) => {
            const range = document.createRange();
            range.selectNodeContents(row);
            return {
              label: row.textContent,
              offset: center(row.getBoundingClientRect()) - axis,
              text: range.getBoundingClientRect(),
              selected: row.hasAttribute('data-selected'),
            };
          })
          .filter(({ text }) => text.bottom > viewport.top && text.top < viewport.bottom)
          .sort((a, b) => a.text.top - b.text.top);
        const separator = wheel.querySelector('.rp-wheel-separator');
        return {
          labels: measured.map(({ label }) => label),
          aligned: measured.every(
            ({ offset, selected }, index) =>
              Math.abs(offset - (index - 2) * 44) <= 3 && selected === (index === 2),
          ),
          noOverlap: measured.every(
            ({ text }, index) => index === 0 || measured[index - 1]!.text.bottom <= text.top,
          ),
          separatorAligned:
            !separator || Math.abs(center(separator.getBoundingClientRect()) - axis) <= 3,
        };
      }),
    )
    .toEqual({ labels, aligned: true, noOverlap: true, separatorAligned: true });
}

test('bánh xe căn giữa năm hàng và cập nhật khi chọn nhanh hoặc nhấn phím', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await openGallery(page);
  const time = await openOverlay(page, timeTrigger);
  const hour = time.overlay.getByRole('spinbutton', { name: 'Giờ' });
  const minute = time.overlay.getByRole('spinbutton', { name: 'Phút' });
  await expectWheelColumn(hour, ['03', '04', '05', '06', '07']);
  await expectWheelColumn(minute, ['00', '05', '07', '10', '15']);
  await expect(time.overlay.getByRole('button', { name: 'Chọn 05:07' })).toBeVisible();
  await time.overlay.getByRole('radio', { name: '06:00' }).click();
  await expectWheelColumn(hour, ['04', '05', '06', '07', '08']);
  await expectWheelColumn(minute, ['50', '55', '00', '05', '10']);
  await expect(time.overlay.getByRole('button', { name: 'Chọn 06:00' })).toBeVisible();
  await minute.press('ArrowDown');
  await expectWheelColumn(minute, ['55', '00', '05', '10', '15']);
  await expect(time.overlay.getByRole('button', { name: 'Chọn 06:05' })).toBeVisible();
  const bounds = (await minute.boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await expect(time.overlay.getByRole('button', { name: 'Chọn 06:05' })).toBeDisabled();
  await page.mouse.move(x, y - 44, { steps: 4 });
  await page.mouse.up();
  await expectWheelColumn(minute, ['00', '05', '10', '15', '20']);
  await expect(time.overlay.getByRole('button', { name: 'Chọn 06:10' })).toBeVisible();
  await minute.evaluate((element) => element.scrollBy(0, 88));
  await expectWheelColumn(minute, ['10', '15', '20', '25', '30']);
  await expect(time.overlay.getByRole('button', { name: 'Chọn 06:20' })).toBeEnabled();
  await escapeOverlay(page, time.overlay, time.trigger);
});

test('thời lượng đổi 5 phút, chọn nhanh, nhập trực tiếp và chỉ lưu khi xác nhận', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await openGallery(page);
  const duration = await openOverlay(page, durationTrigger);
  const minutes = duration.overlay.getByRole('spinbutton', { name: 'Thời lượng (phút)' });
  await expect(minutes).toHaveValue('45');
  await expect(duration.overlay.getByRole('button', { name: 'Chọn 45 phút' })).toBeVisible();
  await duration.overlay.getByRole('radio', { name: '60', exact: true }).click();
  await expect(minutes).toHaveValue('60');
  await duration.overlay.getByRole('button', { name: 'Tăng 5 phút' }).click();
  await expect(minutes).toHaveValue('65');
  await duration.overlay.getByRole('button', { name: 'Giảm 5 phút' }).click();
  await expect(minutes).toHaveValue('60');
  await minutes.fill('241');
  await expect(duration.overlay.getByRole('button', { name: 'Chọn 241 phút' })).toBeDisabled();
  await minutes.fill('63');
  await expectNoSeriousA11yViolations(page);
  await expectTouchTargets(duration.overlay);
  await duration.overlay.getByRole('button', { name: 'Chọn 63 phút' }).click();
  await expect(duration.trigger).toContainText('63 phút');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Component · ${colorScheme === 'light' ? 'Sáng' : 'Tối'}`, () => {
    test.use({
      colorScheme,
      reducedMotion: 'reduce',
      timezoneId: colorScheme === 'light' ? 'Pacific/Kiritimati' : 'Pacific/Honolulu',
    });

    test('gallery, sheet, popover và hộp xác nhận qua axe khi đang mở', async ({ page }) => {
      test.setTimeout(60_000);
      await openGallery(page);
      await expect(page.locator('body')).toHaveCSS(
        'background-color',
        colorScheme === 'light' ? 'rgb(242, 243, 247)' : 'rgb(11, 13, 18)',
      );
      await expectNoSeriousA11yViolations(page);

      for (const [name, role] of [
        [sheetTrigger, 'dialog'],
        [popoverTrigger, 'dialog'],
        [confirmTrigger, 'alertdialog'],
      ] as const) {
        const { trigger, overlay } = await openOverlay(page, name, role);
        await expectNoSeriousA11yViolations(page);
        await expectTouchTargets(overlay);
        await escapeOverlay(page, overlay, trigger);
      }
    });

    test('lịch và bánh xe giờ qua axe, có nhập 05:07 bằng bàn phím', async ({ page }) => {
      test.setTimeout(60_000);
      await openGallery(page);
      const committedDate =
        (await page.getByRole('button', { name: dateTrigger }).textContent()) ?? '';
      const date = await openOverlay(page, dateTrigger);
      const calendar = date.overlay.getByRole('grid');
      await expect(calendar).toBeVisible();
      if ((page.viewportSize()?.width ?? 0) >= 900) {
        const popup = (await date.overlay.boundingBox())!;
        const grid = (await calendar.boundingBox())!;
        const note = date.overlay.getByText(/Chọn từ 9\/5 đến 20\/6\/2027/);
        expect(popup.width).toBeCloseTo(340, 0);
        expect(grid.width).toBeCloseTo(308, 0);
        expect((await note.boundingBox())!.height).toBeGreaterThan(26);
      }
      await expect(date.overlay.getByText('Tháng 5 năm 2027')).toBeVisible();
      await expect(calendar.locator('thead th').first()).toHaveText('T2');
      await expectNoSeriousA11yViolations(page);
      await expectTouchTargets(date.overlay);
      const selectedDay = calendar.getByRole('gridcell', { selected: true }).getByRole('button');
      await expect(selectedDay).toHaveText('16');
      await selectedDay.focus();
      await page.keyboard.press('ArrowRight');
      await expect(calendar.getByText('17', { exact: true })).toBeFocused();
      await page.keyboard.press('Enter');
      if ((page.viewportSize()?.width ?? 0) < 900) {
        await expect(selectedDay).toHaveText('17');
        await date.overlay.getByRole('button', { name: 'Huỷ', exact: true }).click();
        await expect(date.trigger).toHaveText(committedDate);
      } else {
        await expect(date.trigger).toHaveText(/17\/5\/2027/);
      }
      await expect(date.overlay).toBeHidden();
      await expect(date.trigger).toBeFocused();

      const time = await openOverlay(page, timeTrigger);
      await expect(time.overlay.getByRole('spinbutton', { name: 'Phút' })).toHaveAttribute(
        'aria-valuenow',
        '7',
      );
      await expectNoSeriousA11yViolations(page);
      await time.overlay.getByRole('button', { name: 'Nhập bằng bàn phím' }).click();
      await expect(time.overlay.locator('input[type="time"]')).toHaveValue('05:07');
      await expect(time.overlay.locator('input[type="time"]')).toBeFocused();
      await expectNoSeriousA11yViolations(page);
      await expectTouchTargets(time.overlay);
      await escapeOverlay(page, time.overlay, time.trigger);
    });
  });
}

test('đổi Sáng/Tối và không tràn ngang khi mở lớp phủ ở 375 px', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 375, height: 812 });
  await openGallery(page);
  await expectNoHorizontalOverflow(page);
  await page.getByRole('button', { name: /chế độ tối|^tối$/i }).click();
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
  await page.getByRole('button', { name: /chế độ sáng|^sáng$/i }).click();
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');

  for (const [name, role] of [
    [sheetTrigger, 'dialog'],
    [popoverTrigger, 'dialog'],
    [confirmTrigger, 'alertdialog'],
    [dateTrigger, 'dialog'],
    [timeTrigger, 'dialog'],
    [durationTrigger, 'dialog'],
  ] as const) {
    const { trigger, overlay } = await openOverlay(page, name, role);
    if (name === dateTrigger) await expect(overlay.getByRole('grid')).toBeVisible();
    if (name === timeTrigger) {
      await expect(overlay.getByRole('button', { name: 'Nhập bằng bàn phím' })).toBeVisible();
    }
    await expectNoHorizontalOverflow(page, overlay);
    await expectTouchTargets(overlay);
    await escapeOverlay(page, overlay, trigger);
  }
});

test('sheet, popover, toast, lịch và bánh xe hoạt động với style-src của bản build', async ({
  page,
  request,
}) => {
  const preview = await request.get(PREVIEW_URL);
  const previewHeaders = preview.headers();
  const productionStyle = previewHeaders['content-security-policy']
    ?.split(';')
    .map((directive) => directive.trim())
    .find((directive) => directive.startsWith('style-src '));
  expect(productionStyle).toBe("style-src 'self'");
  const swResponse = await request.get(new URL('/sw.js', PREVIEW_URL).href);
  expect(swResponse.ok()).toBe(true);
  const worker = await swResponse.text();
  for (const name of ['DatePickerCalendar', 'PickerWheel']) {
    const cachedPath = worker.match(new RegExp(`"/assets/(${name}-[^"]+\\.js)"`))?.[1];
    expect(cachedPath, `Chunk ${name} có trong precache`).toBeDefined();
    const chunk = await request.get(new URL(`/assets/${cachedPath}`, PREVIEW_URL).href);
    expect(chunk.ok()).toBe(true);
  }

  // Vite dev chèn CSS entry qua JS; dùng chính CSS đã xử lý của Vite dưới dạng link như production.
  // Giữ nguyên script dev của Vite và không can thiệp vào các module của component.
  await page.route(
    (url) => url.pathname === '/src/web/styles.css' && !url.searchParams.has('direct'),
    (route) => route.fulfill({ contentType: 'text/javascript', body: 'export {};' }),
  );
  await page.route('**/dev/ui', async (route) => {
    const response = await route.fetch();
    const headers = response.headers();
    delete headers['content-length'];
    delete headers['content-encoding'];
    const devDirectives = headers['content-security-policy']
      ?.split(';')
      .map((directive) => directive.trim())
      .filter((directive) => directive && !directive.startsWith('style-src '));
    await route.fulfill({
      response,
      headers: {
        ...headers,
        'content-security-policy': [...(devDirectives ?? []), productionStyle].join('; '),
      },
      body: (await response.text()).replace(
        '</head>',
        '<link rel="stylesheet" href="/src/web/styles.css?direct"></head>',
      ),
    });
  });

  const styleViolations: string[] = [];
  await page.exposeFunction('recordGalleryStyleViolation', (violation: string) => {
    styleViolations.push(violation);
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      if (!event.effectiveDirective.startsWith('style-src')) return;
      const report = Reflect.get(window, 'recordGalleryStyleViolation') as (detail: string) => void;
      report(`${event.effectiveDirective} ${event.blockedURI}`);
    });
  });

  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  const response = await openGallery(page);
  expect(response?.headers()['content-security-policy']).toContain("style-src 'self'");
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(242, 243, 247)');

  const sheet = await openOverlay(page, sheetTrigger);
  await escapeOverlay(page, sheet.overlay, sheet.trigger);
  const popover = await openOverlay(page, popoverTrigger);
  await escapeOverlay(page, popover.overlay, popover.trigger);

  const date = await openOverlay(page, dateTrigger);
  await expect(date.overlay.getByRole('grid')).toBeVisible();
  await escapeOverlay(page, date.overlay, date.trigger);

  const time = await openOverlay(page, timeTrigger);
  await expect(time.overlay.getByRole('spinbutton', { name: 'Phút' })).toHaveAttribute(
    'aria-valuenow',
    '7',
  );
  await time.overlay.getByRole('button', { name: 'Nhập bằng bàn phím' }).click();
  await expect(time.overlay.locator('input[type="time"]')).toHaveValue('05:07');
  await escapeOverlay(page, time.overlay, time.trigger);
  const duration = await openOverlay(page, durationTrigger);
  await expect(duration.overlay.getByRole('spinbutton', { name: 'Thời lượng (phút)' })).toHaveValue(
    '45',
  );
  await escapeOverlay(page, duration.overlay, duration.trigger);

  await page.getByRole('button', { name: toastTrigger }).click();
  await expect(page.getByText('Đã lưu thay đổi', { exact: true }).first()).toBeVisible();
  const closeToast = page.getByRole('button', { name: 'Đóng thông báo' });
  await expect(closeToast).toBeInViewport({ ratio: 1 });
  const closeBounds = await closeToast.boundingBox();
  expect(closeBounds?.height).toBeGreaterThanOrEqual(44);
  expect(closeBounds?.width).toBeGreaterThanOrEqual(44);
  if ((page.viewportSize()?.width ?? 0) < 900) {
    const tabBar = page.getByRole('navigation', { name: 'Điều hướng chính' });
    const tabBarBounds = await tabBar.boundingBox();
    expect(tabBarBounds).not.toBeNull();
    expect(closeBounds!.y + closeBounds!.height).toBeLessThanOrEqual(tabBarBounds!.y);
  }
  // Đợi một lượt render để nhận sự kiện CSP của toast trước khi kiểm.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  expect(styleViolations).toEqual([]);
  await expect(page.locator('style')).toHaveCount(0);
});
