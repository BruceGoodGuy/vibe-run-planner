import { LocalDateSchema, type RuleResult } from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { formatPlanPace, formatPlanTime } from './format';
import { planWarningText, ruleText } from './rule-text';

const baseline: RuleResult = {
  code: 'V03',
  status: 'pass',
  severity: 'block',
  evidence: 'app_rule',
  sources: ['app-rule'],
  unit: 'meters',
  actual: 11400,
  threshold: { min: 11400, max: 11400 },
  violations: [],
};

describe('chuỗi kiểm tra plan', () => {
  it('nêu số đo và ngưỡng của cảnh báo, không làm tròn lấn qua ngưỡng', () => {
    const recovery = (actual: number) =>
      planWarningText({
        code: 'RECOVERY_REDUCTION',
        weekIndex: 3,
        date: null,
        actual,
        threshold: { min: 20, max: 30 },
      });
    expect(recovery(19.99)).toBe(
      'Tuần 4: tuần hồi phục giảm 19,9% km so với tuần thường trước, nên giảm 20–30%.',
    );
    expect(recovery(30.01)).toContain('giảm 30,1% km');
    expect(recovery(-10)).toContain('tuần hồi phục không giảm km');
    const at = { weekIndex: 1, date: LocalDateSchema.parse('2026-12-27') };
    expect(
      planWarningText({
        ...at,
        code: 'LONG_RUN_SHARE',
        actual: 30.01,
        threshold: { min: null, max: 30 },
      }),
    ).toMatch(/^Tuần 2 · .*: chạy dài chiếm 30,1% km tuần, nên tối đa 30%\.$/);
    expect(
      planWarningText({
        ...at,
        code: 'LONG_RUN_DURATION',
        actual: 9001,
        threshold: { min: null, max: 9000 },
      }),
    ).toContain('chạy dài 2:30:01, nên tối đa 2:30:00.');
  });

  it('định dạng km và pace theo kiểu hiển thị của app', () => {
    expect(ruleText(baseline)).toMatchObject({
      actual: '11,4 km · mốc trung bình 4 tuần',
      threshold: '= 11,4 km',
    });
    expect(formatPlanPace(283)).toBe('4:43/km');
  });

  it('đổi thời lượng từ 1 giờ thành h:mm:ss và giữ pace dạng m:ss/km', () => {
    expect(formatPlanTime(3599)).toBe('59:59');
    expect(formatPlanTime(3600)).toBe('1:00:00');
    expect(formatPlanTime(3965)).toBe('1:06:05');
    expect(formatPlanTime(36_000)).toBe('10:00:00');
    expect(formatPlanPace(3605)).toBe('60:05/km');
  });

  it('đổi tỉ lệ tổng km thành mức tăng, giữ ngưỡng loại trừ và địa điểm vi phạm', () => {
    expect(
      ruleText({
        ...baseline,
        code: 'V04',
        status: 'fail',
        evidence: 'research',
        sources: ['nielsen-2014'],
        unit: 'ratio',
        threshold: { min: null, max: 1.3 },
        actual: 1.315,
        violations: [
          {
            reason: 'TWO_WEEK_GROWTH',
            weekIndex: 1,
            date: LocalDateSchema.parse('2026-12-28'),
            threshold: { min: null, max: 1.3 },
            actual: 1.315,
          },
        ],
      }),
    ).toMatchObject({
      actual: 'Thay đổi cao nhất 31,5%',
      threshold: '< 30%',
      sources: ['Nielsen và cộng sự, JOSPT 2014'],
      violations: ['Mức tăng km chạm hoặc vượt ngưỡng · Tuần 2 · 28/12/2026 · 31,5% · < 30%'],
    });
  });

  it.each([
    [1.29998, 'pass', '29,9%'],
    [1.3 - Number.EPSILON, 'pass', '29,9%'],
    [1.3, 'fail', '30%'],
  ] as const)('V04 giữ phép so sánh nghiêm tại tỉ lệ %s', (actual, status, shown) => {
    const threshold = { min: null, max: 1.3 };
    expect(
      ruleText({
        ...baseline,
        code: 'V04',
        status,
        unit: 'ratio',
        actual,
        threshold,
        violations:
          status === 'fail'
            ? [{ reason: 'TWO_WEEK_GROWTH', weekIndex: null, date: null, actual, threshold }]
            : [],
      }),
    ).toMatchObject({ actual: `Thay đổi cao nhất ${shown}`, threshold: '< 30%' });
  });

  it('V04 hiển thị chạm ngưỡng nếu phép so chéo chặn dù thương số nhỏ hơn 1,30', () => {
    const threshold = { min: null, max: 1.3 };
    const actual = 2631.2 / 2024;
    expect(actual).toBeLessThan(1.3);
    expect(
      ruleText({
        ...baseline,
        code: 'V04',
        status: 'fail',
        unit: 'ratio',
        actual,
        threshold,
        violations: [{ reason: 'TWO_WEEK_GROWTH', weekIndex: null, date: null, actual, threshold }],
      }),
    ).toMatchObject({
      actual: 'Thay đổi cao nhất 30%',
      threshold: '< 30%',
      violations: ['Mức tăng km chạm hoặc vượt ngưỡng · 30% · < 30%'],
    });
  });

  it.each([
    [74.9999, 'fail', '74,9%'],
    [75, 'pass', '75%'],
    [75.0001, 'pass', '75%'],
    [87.15, 'pass', '87,1%'],
  ] as const)('V05 giữ phép so sánh với ngưỡng dưới tại %s%%', (actual, status, shown) => {
    const threshold = { min: 75, max: null };
    expect(
      ruleText({
        ...baseline,
        code: 'V05',
        status,
        unit: 'percent',
        actual,
        threshold,
        violations:
          status === 'fail'
            ? [{ reason: 'EASY_TIME_LOW', weekIndex: null, date: null, actual, threshold }]
            : [],
      }),
    ).toMatchObject({ actual: `Tuần thấp nhất ${shown} chạy nhẹ`, threshold: '≥ 75%' });
  });

  it('hiện số ngày cho lỗi độ dài giảm tải và phần trăm giảm cho kết quả chung', () => {
    expect(
      ruleText({
        ...baseline,
        code: 'V09',
        status: 'fail',
        actual: 53.5,
        threshold: { min: 40, max: 59 },
        unit: 'percent',
        violations: [
          {
            reason: 'TAPER_LENGTH',
            weekIndex: null,
            date: null,
            actual: 9,
            threshold: { min: 10, max: 10 },
          },
        ],
      }),
    ).toMatchObject({
      actual: 'Khối lượng giảm 46,5%',
      threshold: 'giảm 41–60%',
      violations: ['Số ngày giảm tải sai theo cự ly · 9 ngày · = 10 ngày'],
    });
  });

  it.each([
    [39.9999, 'TAPER_VOLUME_LOW', '60,1%'],
    [59.0001, 'TAPER_VOLUME_HIGH', '40,9%'],
    [59, 'TAPER_VOLUME_HIGH', '40,9%'],
  ] as const)('V09 hiện mức giảm ngoài ngưỡng khi giữ %s%%', (actual, reason, shown) => {
    const threshold = { min: 40, max: 59 };
    const rendered = ruleText({
      ...baseline,
      code: 'V09',
      status: 'fail',
      unit: 'percent',
      actual,
      threshold,
      violations: [{ reason, actual, date: null, weekIndex: null, threshold }],
    });
    expect(rendered.actual).toBe(`Khối lượng giảm ${shown}`);
    expect(rendered.violations[0]).toContain(` · giảm ${shown} · giảm 41–60%`);
  });

  it('V09 giữ mức giảm trong khoảng nếu khối lượng đạt, kể cả khi sai số ngày', () => {
    expect(
      ruleText({
        ...baseline,
        code: 'V09',
        status: 'fail',
        unit: 'percent',
        actual: 59.00000000000001,
        threshold: { min: 40, max: 59 },
        violations: [
          {
            reason: 'TAPER_LENGTH',
            weekIndex: null,
            date: null,
            actual: 9,
            threshold: { min: 10, max: 10 },
          },
        ],
      }),
    ).toMatchObject({ actual: 'Khối lượng giảm 41%', threshold: 'giảm 41–60%' });
  });

  it('V14 hiện đoạn vượt trần ở đúng phía ngưỡng khi phần trăm chia ra chạm trần', () => {
    expect(
      ruleText({
        ...baseline,
        code: 'V14',
        status: 'fail',
        unit: 'count',
        actual: 1,
        threshold: { min: null, max: 0 },
        violations: [
          {
            reason: 'THRESHOLD_OVER',
            weekIndex: null,
            date: null,
            actual: 10,
            threshold: { min: null, max: 10 },
          },
        ],
      }).violations[0],
    ).toContain(' · 10,1% · ≤ 10%');
  });

  it('hiện số đo bị thiếu và vẫn giữ ngưỡng của vi phạm', () => {
    const threshold = { min: null, max: 1.3 };
    expect(
      ruleText({
        ...baseline,
        code: 'V04',
        status: 'fail',
        unit: 'ratio',
        actual: null,
        threshold,
        violations: [
          { reason: 'TWO_WEEK_GROWTH', weekIndex: null, date: null, actual: null, threshold },
        ],
      }),
    ).toMatchObject({
      actual: 'Không có số đo.',
      threshold: '< 30%',
      violations: ['Mức tăng km chạm hoặc vượt ngưỡng · không có số đo · < 30%'],
    });
  });

  it('hiện ngưỡng đếm lỗi và ngưỡng mốc thành tích bằng chữ thường', () => {
    expect(
      ruleText({ ...baseline, code: 'V10', unit: 'count', threshold: { min: null, max: 0 } })
        .threshold,
    ).toBe('không có lỗi');
    expect(
      ruleText({ ...baseline, code: 'V02', unit: 'count', threshold: { min: 1, max: null } })
        .threshold,
    ).toBe('cần mốc hợp lệ hoặc bài test tuần đầu');
    expect(
      ruleText({ ...baseline, code: 'V02', unit: 'count', threshold: { min: null, max: 0 } })
        .threshold,
    ).toBe('chỉ chạy nhẹ theo PAR-Q+');
  });

  it('ghi rõ số giây V12 là phần tiến bộ', () => {
    expect(
      ruleText({
        ...baseline,
        code: 'V12',
        unit: 'seconds',
        actual: 53,
        threshold: { min: null, max: 60 },
      }),
    ).toMatchObject({ actual: 'Phần tiến bộ 53 giây', threshold: '≤ 60 giây' });
  });

  it('không hiển thị ngưỡng tiến bộ khi quy tắc không áp dụng', () => {
    expect(
      ruleText({
        ...baseline,
        code: 'V12',
        status: 'not_applicable',
        unit: 'seconds',
        actual: null,
        threshold: { min: null, max: 0 },
      }),
    ).toMatchObject({ actual: 'Không áp dụng cho bản nháp này.', threshold: null });
  });
});
