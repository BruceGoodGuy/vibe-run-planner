import type {
  EvidenceLevel,
  PlanWarning,
  RuleCode,
  RuleResult,
  RuleSource,
  RuleUnit,
  RuleViolation,
  RuleViolationReason,
} from '@run-planner/contracts';
import { formatNumberVi } from '@run-planner/ui';
import { formatPlanDate, formatPlanKm, formatPlanTime } from './format';

const titles: Record<RuleCode, string> = {
  V01: 'Đủ dữ liệu bắt buộc',
  V02: 'Mốc thành tích hoặc buổi test',
  V03: 'Mốc tính tăng km',
  V04: 'Tăng km trong 2 tuần',
  V05: 'Thời gian chạy nhẹ',
  V06: 'Bài nặng mỗi tuần',
  V07: 'Khoảng cách giữa bài nặng',
  V08: 'Gym chân trước bài nặng và ngày đua',
  V09: 'Giảm tải trước ngày đua',
  V10: 'Nằm trong giờ rảnh',
  V11: 'Pace và nhịp tim truy được về vùng tập',
  V12: 'Phần tiến bộ trong mục tiêu',
  V13: 'Tính lại ra cùng plan',
  V14: 'Khối lượng pace T và I mỗi buổi',
  V15: 'Mỗi buổi có mục đích và nguồn số',
};

export const ruleSourceText: Record<RuleSource, string> = {
  'app-rule': 'Quy tắc app',
  'nielsen-2014': 'Nielsen và cộng sự, JOSPT 2014',
  'stoggl-sperlich-2015': 'Stöggl và Sperlich, Frontiers in Physiology 2015',
  'friel-2009': 'Joe Friel, Quick Guide to Setting Zones (2009)',
  'bosquet-2007': 'Bosquet và cộng sự, Medicine & Science in Sports & Exercise 2007',
  'wang-2023': 'Wang và cộng sự, PLOS ONE 2023',
  'daniels-running-formula': 'Daniels’ Running Formula',
  'daniels-gilbert-1979': 'Daniels và Gilbert, 1979',
};

export const evidenceText: Record<EvidenceLevel, string> = {
  research: 'Nghiên cứu',
  debated: 'Còn tranh luận',
  app_rule: 'Quy tắc app',
};

const reasons: Record<RuleViolationReason, string> = {
  REQUIRED_DATA_UNCHECKED: 'Chưa kiểm được dữ liệu bắt buộc',
  DATA_MISSING: 'Thiếu dữ liệu',
  DATA_EXPIRED: 'Dữ liệu đã quá hạn',
  BENCHMARK_TEST_MISSING: 'Mốc chưa dùng được và tuần đầu thiếu buổi test',
  EASY_ONLY_HAS_HARD: 'Có bài nặng trong plan chỉ chạy nhẹ theo PAR-Q+',
  BASELINE_MISMATCH: 'Mốc khác trung bình 4 tuần',
  TWO_WEEK_GROWTH: 'Mức tăng km chạm hoặc vượt ngưỡng',
  EASY_TIME_LOW: 'Tỉ lệ thời gian chạy nhẹ dưới ngưỡng',
  TOO_MANY_HARD: 'Quá nhiều bài nặng trong tuần',
  HARD_TOO_CLOSE: 'Hai mốc nặng quá gần nhau',
  LEG_GYM_BEFORE_HARD: 'Gym chân quá gần bài nặng sau đó',
  LEG_GYM_BEFORE_RACE: 'Gym chân quá gần ngày đua',
  TAPER_LENGTH: 'Số ngày giảm tải sai theo cự ly',
  TAPER_VOLUME_LOW: 'Giảm khối lượng quá nhiều',
  TAPER_VOLUME_HIGH: 'Giảm khối lượng quá ít',
  OUTSIDE_AVAILABILITY: 'Buổi tập nằm ngoài lịch rảnh của plan',
  OVER_MAX_DURATION: 'Buổi tập dài hơn thời gian rảnh',
  PACE_MISMATCH: 'Dải pace lệch vùng tập',
  HR_MISMATCH: 'Dải nhịp tim lệch vùng tập',
  TARGET_WITHOUT_SOURCE: 'Thiếu nguồn tính vùng tập',
  PROGRESS_OVER_CAP: 'Phần tiến bộ vượt trần',
  ENGINE_VERSION_CHANGED: 'Phiên bản engine đã thay đổi. Hãy tạo lại plan',
  NOT_REPRODUCIBLE: 'Kết quả tính lại khác bản nháp',
  THRESHOLD_OVER: 'Đoạn T thiếu số mét hoặc vượt tỉ lệ km tuần',
  INTERVAL_OVER: 'Đoạn I thiếu số mét hoặc vượt tỉ lệ km tuần',
  TRACE_INCOMPLETE: 'Thiếu mục đích hoặc thông tin truy vết',
};

const requiredDataText: Record<NonNullable<RuleViolation['item']>, string> = {
  race: 'cuộc đua',
  race_forecast: 'dự báo ngày đua',
  training_history: 'lịch sử tập',
  benchmark: 'mốc thành tích',
  heart_rate: 'mốc nhịp tim',
  availability: 'lịch rảnh',
  gym: 'lịch gym',
  injury: 'chấn thương',
  par_q: 'PAR-Q+',
};

const violationUnits: Partial<Record<RuleViolationReason, RuleUnit>> = {
  LEG_GYM_BEFORE_HARD: 'hours',
  LEG_GYM_BEFORE_RACE: 'days',
  TAPER_LENGTH: 'days',
  OVER_MAX_DURATION: 'seconds',
  THRESHOLD_OVER: 'percent',
  INTERVAL_OVER: 'percent',
};

type ThresholdSide = 'below' | 'above';

const percentageViolationSides: Partial<Record<RuleViolationReason, ThresholdSide>> = {
  TWO_WEEK_GROWTH: 'above',
  EASY_TIME_LOW: 'below',
  TAPER_VOLUME_LOW: 'above', // Giữ quá ít tức là giảm quá nhiều.
  TAPER_VOLUME_HIGH: 'below',
  THRESHOLD_OVER: 'above',
  INTERVAL_OVER: 'above',
};

const countLabels: Partial<Record<RuleCode, string>> = {
  V06: 'bài nặng/tuần',
  V08: 'lần sai lịch',
  V10: 'lỗi lịch hoặc thời lượng',
  V11: 'lỗi vùng tập',
  V14: 'lỗi đoạn T/I',
  V15: 'buổi thiếu truy vết',
};

function floorTenths(value: number, scale: number): number {
  const tenths = Math.floor(value * scale);
  // Nhân số thực có thể đưa giá trị ngay dưới một vạch lên đúng vạch.
  return value < tenths / scale ? tenths - 1 : tenths;
}

const formatGrowth = (tenths: number) => `${formatNumberVi((tenths - 1000) / 10)}%`;

function formatValue(value: number, unit: RuleUnit, code: RuleCode) {
  switch (unit) {
    case 'ratio':
      return formatGrowth(floorTenths(value, 1000));
    case 'meters':
      return formatPlanKm(value);
    case 'percent':
      return `${formatNumberVi(value)}%`;
    case 'hours':
      return `${formatNumberVi(value)} giờ`;
    case 'days':
      return `${formatNumberVi(value)} ngày`;
    case 'seconds':
      return `${formatNumberVi(value)} giây`;
    case 'version':
      return `v${formatNumberVi(value)}`;
    case 'items':
      return `${formatNumberVi(value)} nhóm`;
    case 'count':
      return [formatNumberVi(value), countLabels[code]].filter(Boolean).join(' ');
  }
}

function measuredPercent(
  value: number,
  bounds: RuleViolation['threshold'],
  side: ThresholdSide | undefined,
): string {
  let tenths = floorTenths(value, 10);
  // Giữ số đã làm tròn ở cùng phía ngưỡng với phép so sánh của validator.
  if (bounds?.min != null) {
    const lower = Math.ceil(bounds.min * 10);
    tenths = side === 'below' ? Math.min(tenths, lower - 1) : Math.max(tenths, lower);
  }
  if (bounds?.max != null) {
    const upper = Math.floor(bounds.max * 10);
    tenths = side === 'above' ? Math.max(tenths, upper + 1) : Math.min(tenths, upper);
  }
  return `${formatNumberVi(tenths / 10)}%`;
}

function formatMeasurement(
  value: number,
  unit: RuleUnit,
  code: RuleCode,
  bounds: RuleViolation['threshold'],
  side: ThresholdSide | undefined,
) {
  if (unit === 'ratio' && bounds?.max != null) {
    // V04 so chéo trước khi chia. Phép chia có thể làm lệch kết quả đúng tại ngưỡng.
    const tenths = floorTenths(value, 1000);
    const limit = Math.ceil(bounds.max * 1000);
    return formatGrowth(side === 'above' ? Math.max(tenths, limit) : Math.min(tenths, limit - 1));
  }
  if (unit === 'percent') {
    if (code !== 'V09') return measuredPercent(value, bounds, side);
    const reductionBounds = {
      min: bounds?.max == null ? null : 100 - bounds.max,
      max: bounds?.min == null ? null : 100 - bounds.min,
    };
    return `giảm ${measuredPercent(100 - value, reductionBounds, side)}`;
  }
  return formatValue(value, unit, code);
}

function formatBounds(
  { min, max }: RuleResult['threshold'],
  unit: RuleUnit,
  code: RuleCode,
): string | null {
  const value = (n: number) => formatValue(n, unit, code);
  if (min !== null && max !== null) {
    if (code === 'V09' && unit === 'percent') {
      return `giảm ${formatNumberVi(100 - max)}–${value(100 - min)}`;
    }
    return min === max ? `= ${value(min)}` : `${value(min)} đến ${value(max)}`;
  }
  if (min !== null) return `≥ ${value(min)}`;
  if (unit === 'count' && max === 0) return 'không có lỗi';
  if (max !== null) return `${code === 'V04' ? '<' : '≤'} ${value(max)}`;
  return null;
}

function actualText({
  code,
  actual,
  threshold,
  unit,
  status,
  violations,
  benchmarkAgeWaiverDays,
}: RuleResult) {
  if (status === 'not_applicable') return 'Không áp dụng cho bản nháp này.';
  if (actual === null) return code === 'V07' ? 'Chưa có cặp mốc nặng.' : 'Không có số đo.';
  const side = violations.map(({ reason }) => percentageViolationSides[reason]).find(Boolean);
  const measurement = formatMeasurement(actual, unit, code, threshold, side);
  switch (code) {
    case 'V01':
      if (benchmarkAgeWaiverDays !== undefined && threshold.min !== null) {
        return `${formatNumberVi(actual)}/${formatNumberVi(threshold.min + 1)} nhóm bắt buộc còn hạn. Mốc thành tích quá hạn, được miễn khi sửa bài.`;
      }
      return threshold.min === null
        ? measurement
        : `${formatNumberVi(actual)}/${formatNumberVi(threshold.min)} nhóm bắt buộc còn hạn`;
    case 'V02':
      return threshold.max === 0
        ? `${formatNumberVi(actual)} buổi có đoạn nặng`
        : actual > 0
          ? 'Có mốc hợp lệ hoặc buổi test tuần đầu.'
          : 'Thiếu mốc hợp lệ và buổi test tuần đầu.';
    case 'V03':
      return `${formatPlanKm(actual)} · mốc trung bình 4 tuần`;
    case 'V04':
      return `Thay đổi cao nhất ${measurement}`;
    case 'V05':
      return `Tuần thấp nhất ${measurement} chạy nhẹ`;
    case 'V07':
      return `Khoảng cách ngắn nhất ${measurement}`;
    case 'V09':
      return `Khối lượng ${measurement}`;
    case 'V12':
      return `Phần tiến bộ ${measurement}`;
    case 'V13':
      return status === 'pass'
        ? `Tính lại khớp · engine v${actual}`
        : `Plan dùng engine v${actual}`;
    default:
      return measurement;
  }
}

function violationText({ code, unit }: RuleResult, violation: RuleViolation) {
  const { reason, date, weekIndex, actual, threshold, item } = violation;
  const measuredUnit = violationUnits[reason] ?? unit;
  const description = item ? `${reasons[reason]} (${requiredDataText[item]})` : reasons[reason];
  const measurement =
    actual !== null
      ? formatMeasurement(actual, measuredUnit, code, threshold, percentageViolationSides[reason])
      : measuredUnit === 'ratio' || measuredUnit === 'percent'
        ? 'không có số đo'
        : null;
  const context = [
    weekIndex === null ? null : `Tuần ${formatNumberVi(weekIndex + 1)}`,
    date === null ? null : formatPlanDate(date),
    measurement,
    threshold === null ? null : formatBounds(threshold, measuredUnit, code),
  ];
  return [description, ...context].filter(Boolean).join(' · ');
}

export function ruleText(rule: RuleResult) {
  return {
    title: `${rule.code} · ${titles[rule.code]}`,
    actual: actualText(rule),
    threshold:
      rule.status === 'not_applicable'
        ? null
        : rule.code === 'V02'
          ? rule.threshold.max === 0
            ? 'chỉ chạy nhẹ theo PAR-Q+'
            : 'cần mốc hợp lệ hoặc bài test tuần đầu'
          : formatBounds(rule.threshold, rule.unit, rule.code),
    sources: rule.sources
      .filter((source) => source !== 'app-rule')
      .map((source) => ruleSourceText[source]),
    violations: rule.violations.map((violation) => violationText(rule, violation)),
  };
}

export function planWarningText({ code, weekIndex, date, actual, threshold }: PlanWarning) {
  const at = [`Tuần ${formatNumberVi(weekIndex + 1)}`, date && formatPlanDate(date)]
    .filter(Boolean)
    .join(' · ');
  const min = threshold.min ?? 0;
  const max = threshold.max ?? 0;
  switch (code) {
    case 'LONG_RUN_SHARE':
      return `${at}: chạy dài chiếm ${measuredPercent(actual, threshold, 'above')} km tuần, nên tối đa ${formatNumberVi(max)}%.`;
    case 'LONG_RUN_DURATION':
      return `${at}: chạy dài ${formatPlanTime(actual)}, nên tối đa ${formatPlanTime(max)}.`;
    case 'RECOVERY_REDUCTION': {
      const measured =
        actual < min
          ? measuredPercent(actual, { min, max: null }, 'below')
          : measuredPercent(actual, { min: null, max }, 'above');
      const change = actual > 0 ? `giảm ${measured} km` : 'không giảm km';
      return `${at}: tuần hồi phục ${change} so với tuần thường trước, nên giảm ${formatNumberVi(min)}–${formatNumberVi(max)}%.`;
    }
  }
}
