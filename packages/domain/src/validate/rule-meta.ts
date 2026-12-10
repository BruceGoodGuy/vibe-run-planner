import type { EvidenceLevel, RuleCode, RuleSource, RuleUnit } from '@run-planner/contracts';

/**
 * Mức chặn, mức bằng chứng và nguồn của từng mã (spec §4, §7; Penn duyệt 2026-12-10: mọi mã
 * spec chưa ghi mức là Chặn). Ngưỡng số lấy từ `STANDARD_PLAN_RULES`, `GOAL_RULES`, không chép.
 */
export const VALIDATOR_RULES: Record<
  RuleCode,
  {
    readonly severity: 'block' | 'warn';
    readonly evidence: EvidenceLevel;
    readonly sources: readonly [RuleSource, ...RuleSource[]];
    readonly unit: RuleUnit;
  }
> = {
  V01: { severity: 'block', evidence: 'app_rule', sources: ['app-rule'], unit: 'items' },
  V02: { severity: 'block', evidence: 'app_rule', sources: ['app-rule'], unit: 'count' },
  V03: { severity: 'block', evidence: 'app_rule', sources: ['app-rule'], unit: 'meters' },
  V04: { severity: 'block', evidence: 'research', sources: ['nielsen-2014'], unit: 'ratio' },
  V05: {
    severity: 'block',
    evidence: 'research',
    sources: ['stoggl-sperlich-2015', 'seiler-2010'],
    unit: 'percent',
  },
  V06: {
    severity: 'block',
    evidence: 'research',
    sources: ['stoggl-sperlich-2015'],
    unit: 'count',
  },
  V07: { severity: 'block', evidence: 'app_rule', sources: ['app-rule'], unit: 'hours' },
  V08: { severity: 'block', evidence: 'app_rule', sources: ['app-rule'], unit: 'count' },
  V09: {
    severity: 'block',
    evidence: 'research',
    sources: ['bosquet-2007', 'wang-2023'],
    unit: 'percent',
  },
  V10: { severity: 'block', evidence: 'app_rule', sources: ['app-rule'], unit: 'count' },
  V11: {
    severity: 'block',
    evidence: 'app_rule',
    sources: ['daniels-gilbert-1979', 'daniels-running-formula'],
    unit: 'count',
  },
  V12: { severity: 'block', evidence: 'app_rule', sources: ['app-rule'], unit: 'seconds' },
  V13: { severity: 'block', evidence: 'app_rule', sources: ['app-rule'], unit: 'version' },
  V14: {
    severity: 'block',
    evidence: 'app_rule',
    sources: ['daniels-running-formula'],
    unit: 'count',
  },
  V15: { severity: 'block', evidence: 'app_rule', sources: ['app-rule'], unit: 'count' },
};
