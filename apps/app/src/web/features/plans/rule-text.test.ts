import { LocalDateSchema, type RuleResult } from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { formatPlanPace } from './format';
import { ruleText } from './rule-text';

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
  it('định dạng km và pace theo kiểu hiển thị của app', () => {
    expect(ruleText(baseline)).toMatchObject({
      actual: '11,4 km · mốc trung bình 4 tuần',
      threshold: '= 11,4 km',
    });
    expect(formatPlanPace(283)).toBe('4:43/km');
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

  it('hiện số ngày cho lỗi độ dài giảm tải và phần trăm giữ lại cho kết quả chung', () => {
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
      actual: 'Giữ 53,5% khối lượng khi giảm tải',
      threshold: '40% đến 59%',
      violations: ['Số ngày giảm tải sai theo cự ly · 9 ngày · = 10 ngày'],
    });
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
