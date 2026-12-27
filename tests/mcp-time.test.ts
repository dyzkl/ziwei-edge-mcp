import { describe, it, expect } from 'vitest';
import {
  lookupCityLongitude, equationOfTimeMinutes, chinaDstWindow,
  clockToShichenIndex, resolveBirthTime,
} from '../mcp/time';

describe('MCP 出生时间解析：真太阳时 / 早晚子 / 夏令时', () => {
  it('内置城市表可查经度', () => {
    expect(lookupCityLongitude('北京')).toBeCloseTo(116.4, 1);
    expect(lookupCityLongitude('上海')).toBeCloseTo(121.5, 1);
    expect(lookupCityLongitude('不存在的城市')).toBeUndefined();
  });

  it('均时差在 2 月约 -14 分钟、11 月约 +16 分钟', () => {
    expect(equationOfTimeMinutes(new Date('2000-02-11T04:00:00Z'))).toBeLessThan(-12);
    expect(equationOfTimeMinutes(new Date('2000-11-03T04:00:00Z'))).toBeGreaterThan(13);
  });

  it('识别 1986–1991 中国夏令时窗口', () => {
    expect(chinaDstWindow(1990, 5, 15)).toContain('1990-04-15');
    expect(chinaDstWindow(1990, 4, 14)).toBeUndefined();
    expect(chinaDstWindow(2000, 7, 1)).toBeUndefined();
  });

  it('钟表时间到时辰索引（含早/晚子）', () => {
    expect(clockToShichenIndex(0)).toBe(0);
    expect(clockToShichenIndex(8)).toBe(4);
    expect(clockToShichenIndex(12)).toBe(6);
    expect(clockToShichenIndex(23)).toBe(12);
  });

  it('旧 hour 路径保持兼容且拒绝 12', () => {
    const r = resolveBirthTime({ year: 2000, month: 1, day: 1, hour: 6, gender: 'male' });
    expect(r.hour).toBe(6);
    expect(r.timeMeta.mode).toBe('shichen-index');
    expect(() => resolveBirthTime({ year: 2000, month: 1, day: 1, hour: 12, gender: 'male' }))
      .toThrow(/非法的时辰序号/);
  });

  it('显式晚子时归次日', () => {
    const r = resolveBirthTime({ year: 2000, month: 1, day: 1, hour: 12, gender: 'male', lateZishi: 'next-day' });
    expect([r.year, r.month, r.day]).toEqual([2000, 1, 2]);
    expect(r.hour).toBe(0);
    expect(r.timeMeta.warnings.some(w => w.code === 'LATE_ZISHI')).toBe(true);
  });

  it('clockHour + 城市自动做真太阳时校正', () => {
    const r = resolveBirthTime({ year: 2000, month: 1, day: 31, clockHour: 23, clockMinute: 30, city: '西安', gender: 'male' });
    expect(r.timeMeta.mode).toBe('clock-time');
    expect(r.timeMeta.longitudeSource).toBe('city');
    expect(r.timeMeta.equationOfTimeMinutes).toBeDefined();
    expect(r.timeMeta.trueSolarClock).toBeDefined();
    expect(r.timeMeta.longitudeOffsetMinutes).toBeLessThan(0);
    expect(r.timeMeta.trueSolarClock! < r.timeMeta.inputClock!).toBe(true);
    expect(r.timeMeta.shichenIndex).toBeLessThanOrEqual(11);
  });

  it('clockHour=23 触发晚子时预警并归次日', () => {
    const r = resolveBirthTime({ year: 2000, month: 11, day: 3, clockHour: 23, clockMinute: 0, city: '北京', gender: 'male' });
    expect(r.timeMeta.shichenIndex).toBe(12);
    expect(r.timeMeta.earlyLateZi).toBe('晚子时');
    expect(r.timeMeta.warnings.some(w => w.code === 'LATE_ZISHI')).toBe(true);
    expect([r.year, r.month, r.day]).toEqual([2000, 11, 4]);
    expect(r.hour).toBe(0);
  });

  it('夏令时窗口发出预警并可回拨 1 小时', () => {
    const base = { year: 1990, month: 5, day: 15, clockHour: 8, clockMinute: 0, gender: 'male' as const };
    const adjusted = resolveBirthTime(base);
    expect(adjusted.timeMeta.dstApplied).toBe(true);
    expect(adjusted.timeMeta.warnings.some(w => w.code === 'CHINA_DST_1986_1991')).toBe(true);
    expect(resolveBirthTime({ ...base, dstAdjust: false }).timeMeta.dstApplied).toBeUndefined();
  });

  it('拒绝非法参数', () => {
    expect(() => resolveBirthTime({ year: 2000, month: 1, day: 1, clockHour: 24, gender: 'male' }))
      .toThrow(/clockHour/);
    expect(() => resolveBirthTime({ year: 2000, month: 1, day: 1, clockHour: 8, clockMinute: 60, gender: 'male' }))
      .toThrow(/clockMinute/);
    expect(() => resolveBirthTime({ year: 2000, month: 1, day: 1, hour: 6, gender: 'unknown' }))
      .toThrow(/gender/);
  });
});
