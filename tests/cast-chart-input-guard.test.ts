import { describe, it, expect } from 'vitest';
import { generateChart, assertValidBirthInput } from '../lib/ziwei/algorithm';
import type { BirthInfo } from '../lib/ziwei/types';

/**
 * cast_chart 输入闸门测试
 *
 * 背景：iztro / lunar-javascript 对不存在的公历日期会静默滚动（如 2/30 → 3/2），
 * 生成看似合理实则错误的命盘。MCP 的 cast_chart 工具依赖 generateChart，
 * 因此其输入闸门必须被独立验证。
 */

const VALID: BirthInfo = { year: 2000, month: 1, day: 1, hour: 6, gender: 'male' };

describe('cast_chart / generateChart 输入闸门', () => {
  it('合法出生信息可正常起盘', () => {
    const chart = generateChart(VALID);
    expect(chart.palaces).toHaveLength(12);
    expect(chart.wuxingJuName).toBeTruthy();
    expect(chart.mingGongBranch).toBeGreaterThanOrEqual(0);
    expect(chart.mingGongBranch).toBeLessThanOrEqual(11);
  });

  it('起盘结果包含主星（非全空盘）', () => {
    const chart = generateChart(VALID);
    const majors = chart.palaces.flatMap(p => p.stars.filter(s => s.type === 'major'));
    expect(majors.length).toBeGreaterThan(0);
  });

  it('起盘包含大限序列', () => {
    const chart = generateChart(VALID);
    expect(chart.daXians.length).toBeGreaterThan(0);
    expect(chart.daXians[0].startAge).toBeGreaterThanOrEqual(1);
  });

  it('拒绝不存在的公历日期 2/30（防 iztro 静默滚盘）', () => {
    expect(() => generateChart({ ...VALID, month: 2, day: 30 }))
      .toThrow(/非法的公历日期/);
  });

  it('拒绝不存在的公历日期 4/31', () => {
    expect(() => generateChart({ ...VALID, month: 4, day: 31 }))
      .toThrow(/非法的公历日期/);
  });

  it('拒绝非闰年 2/29', () => {
    expect(() => generateChart({ ...VALID, year: 2001, month: 2, day: 29 }))
      .toThrow(/非法的公历日期/);
  });

  it('拒绝越界时辰 12', () => {
    expect(() => generateChart({ ...VALID, hour: 12 }))
      .toThrow(/非法的时辰序号/);
  });

  it('拒绝负数时辰', () => {
    expect(() => generateChart({ ...VALID, hour: -1 }))
      .toThrow(/非法的时辰序号/);
  });

  it('拒绝非法性别', () => {
    expect(() => assertValidBirthInput(2000, 1, 1, 6, 'unknown'))
      .toThrow(/非法的性别/);
  });

  it('拒绝越界月份 13', () => {
    expect(() => assertValidBirthInput(2000, 13, 1, 6, 'male'))
      .toThrow(/非法的公历日期/);
  });

  it('拒绝非整数年份', () => {
    expect(() => assertValidBirthInput(2000.5, 1, 1, 6, 'male'))
      .toThrow(/非法的公历日期/);
  });

  it('接受时辰边界值 0 与 11', () => {
    expect(() => assertValidBirthInput(2000, 1, 1, 0, 'male')).not.toThrow();
    expect(() => assertValidBirthInput(2000, 1, 1, 11, 'female')).not.toThrow();
  });

  it('闰年 2/29 是合法日期', () => {
    expect(() => assertValidBirthInput(2000, 2, 29, 6, 'male')).not.toThrow();
  });
});
