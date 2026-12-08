import { describe, expect, it } from 'vitest';
import { RIEGEL_EXPONENT } from './riegel-factors';
import { marathonModel1TimeS, VICKERS_MODEL_1 } from './marathon';

describe('Vickers & Vertosick 2016, Model 1 (Additional file 1)', () => {
  it('hệ số chép nguyên văn từ phụ lục', () => {
    expect(VICKERS_MODEL_1).toEqual({
      intercept: 0.16018617,
      riegelVelocityCoef: 0.83076202,
      per10MilesCoef: 0.06423826,
      exponent: 1.07,
    });
  });

  it('bảng Riegel của app dùng đúng số mũ của mô hình', () => {
    expect(RIEGEL_EXPONENT).toBe(VICKERS_MODEL_1.exponent);
  });

  it('5K 21:05 theo km tuần (tính tay bằng công thức của phụ lục)', () => {
    // velocity_Riegel = 42195 / (1265 × 8,439^1,07) = 3,404388 m/s
    expect(marathonModel1TimeS(5000, 1265, 20)).toBeCloseTo(13752.12, 1); // 3:49:12
    expect(marathonModel1TimeS(5000, 1265, 38)).toBeCloseTo(13437.46, 1); // 3:43:57
    expect(marathonModel1TimeS(5000, 1265, 60)).toBeCloseTo(13071.89, 1); // 3:37:51
  });

  it('chậm hơn Riegel thuần (bài: Riegel quá nhanh cho marathon)', () => {
    const riegelOnly = 12394.3; // 1265 × (42195/5000)^1,07
    expect(marathonModel1TimeS(5000, 1265, 38)).toBeGreaterThan(riegelOnly);
  });
});
