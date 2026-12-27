/**
 * 出生时间解析：真太阳时 / 早晚子时 / 1986–1991 中国夏令时预警
 *
 * 只在 mcp/ 层新增，不触碰 5 个受保护文件与排盘内核（lib/ziwei/algorithm.ts）。
 * 算法口径：
 *   - 经度时差 = (经度 - 120) × 4 分钟
 *   - 均时差（Equation of Time）采用 NOAA / Jean Meeus 近似式（分钟）
 *   - 中国夏令时：1986–1991 年官方窗口，钟表时间比北京时间快 1 小时
 *   - 早子时 00:00–00:59 = timeIndex 0；晚子时 23:00–23:59 = timeIndex 12，
 *     默认按次日子时入盘，可显式指定 lateZishi='current-day' 切换口径。
 */

import { PROVINCES } from '../lib/ziwei/cities';

export interface TimeWarning {
  code: string;
  message: string;
}

export type LateZishiRule = 'next-day' | 'current-day';

export interface ResolvedBirthTime {
  year: number;
  month: number;
  day: number;
  hour: number; // 0-11，供 generateChart 使用
  gender: 'male' | 'female';
  name?: string;
  longitude?: number;
  timeMeta: {
    mode: 'shichen-index' | 'clock-time';
    inputClock?: string;
    city?: string;
    longitude?: number;
    longitudeSource?: 'city' | 'explicit';
    equationOfTimeMinutes?: number;
    longitudeOffsetMinutes?: number;
    trueSolarClock?: string;
    dstApplied?: boolean;
    dstWindow?: string;
    shichenIndex: number; // 0-12（12 = 晚子时）
    shichenName: string;
    earlyLateZi?: '早子时' | '晚子时';
    lateZishiRule?: LateZishiRule;
    dateShiftDays: number;
    warnings: TimeWarning[];
  };
}

const SHICHEN_NAMES = ['早子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥', '晚子'];

/** 1986–1991 年中国大陆夏令时窗口（月-日，含首尾） */
const CHINA_DST_WINDOWS: Record<number, [string, string]> = {
  1986: ['05-04', '09-14'],
  1987: ['05-10', '09-13'],
  1988: ['04-17', '09-11'],
  1989: ['04-16', '09-17'],
  1990: ['04-15', '09-16'],
  1991: ['04-14', '09-15'],
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function mdOf(year: number, month: number, day: number): string {
  return `${pad2(month)}-${pad2(day)}`;
}

function utcMs(year: number, month: number, day: number, hour = 0, minute = 0): number {
  const d = new Date(0);
  d.setUTCFullYear(year, month - 1, day);
  d.setUTCHours(hour, minute, 0, 0);
  return d.getTime();
}

function shiftDate(year: number, month: number, day: number, days: number): [number, number, number] {
  if (days === 0) return [year, month, day];
  const d = new Date(0);
  d.setUTCFullYear(year, month - 1, day + days);
  d.setUTCHours(0, 0, 0, 0);
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
}

/** 按内置城市表查找经度（东经为正） */
export function lookupCityLongitude(city: string): number | undefined {
  const q = city.trim();
  if (!q) return undefined;
  for (const province of PROVINCES) {
    for (const c of province.cities) {
      if (c.name === q || `${province.name}${c.name}` === q || `${province.name}/${c.name}` === q) {
        return c.longitude;
      }
    }
  }
  // 仅给省级名称时取省会/首城
  for (const province of PROVINCES) {
    if (province.name === q || province.name.replace(/[省市自治区]$/, '') === q) {
      return province.cities[0]?.longitude;
    }
  }
  return undefined;
}

/** NOAA / Meeus 均时差近似（分钟），输入为 UTC 瞬时 */
export function equationOfTimeMinutes(utcInstant: Date): number {
  const start = utcMs(utcInstant.getUTCFullYear(), 1, 1);
  const dayOfYear = Math.floor((utcInstant.getTime() - start) / 86400000) + 1;
  const hour = utcInstant.getUTCHours() + utcInstant.getUTCMinutes() / 60;
  const gamma = (2 * Math.PI / 365) * (dayOfYear - 1 + (hour - 12) / 24);
  return 229.18 * (
    0.000075
    + 0.001868 * Math.cos(gamma)
    - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma)
    - 0.040849 * Math.sin(2 * gamma)
  );
}

/** 判断日期是否落在 1986–1991 中国夏令时窗口 */
export function chinaDstWindow(year: number, month: number, day: number): string | undefined {
  const window = CHINA_DST_WINDOWS[year];
  if (!window) return undefined;
  const md = mdOf(year, month, day);
  if (md >= window[0] && md <= window[1]) {
    return `${year}-${window[0]} 至 ${year}-${window[1]}`;
  }
  return undefined;
}

/** 钟表时间 → 时辰索引（0–11，23 点后为 12 = 晚子时） */
export function clockToShichenIndex(hour: number, minute = 0): number {
  if (hour === 23) return 12;
  return Math.floor((hour + 1) / 2) % 12;
}

function numArg(args: Record<string, unknown>, field: string, required: boolean): number | undefined {
  const raw = args[field];
  if (raw === undefined || raw === null || raw === '') {
    if (required) throw new Error(`参数 ${field} 缺失或不是有效数字`);
    return undefined;
  }
  const n = typeof raw === 'string' ? Number(raw) : raw;
  if (typeof n !== 'number' || !Number.isFinite(n)) {
    throw new Error(`参数 ${field} 缺失或不是有效数字`);
  }
  return n;
}

function assertInt(value: number, field: string, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`参数 ${field} 超出范围（${min}-${max}）：${value}`);
  }
}

function formatClock(hour: number, minute: number): string {
  return `${pad2(hour)}:${pad2(minute)}`;
}

/**
 * 统一解析 cast_chart 的出生时间参数。
 * - 新路径：clockHour (+ clockMinute) + city / longitude，启用真太阳时、早晚子与夏令时预警。
 * - 旧路径：hour (0-11) 直接作为时辰索引，保持既有行为与测试完全兼容。
 */
export function resolveBirthTime(args: Record<string, unknown>): ResolvedBirthTime {
  const year = numArg(args, 'year', true)!;
  const month = numArg(args, 'month', true)!;
  const day = numArg(args, 'day', true)!;
  assertInt(year, 'year', 1900, 2100);
  assertInt(month, 'month', 1, 12);
  assertInt(day, 'day', 1, 31);

  const gender = args.gender;
  if (gender !== 'male' && gender !== 'female') {
    throw new Error("参数 gender 必须为 'male' 或 'female'");
  }

  const warnings: TimeWarning[] = [];
  const lateZishiRule: LateZishiRule = args.lateZishi === 'current-day' ? 'current-day' : 'next-day';
  if (args.lateZishi !== undefined && args.lateZishi !== 'next-day' && args.lateZishi !== 'current-day') {
    throw new Error("参数 lateZishi 必须为 'next-day' 或 'current-day'");
  }

  let longitude: number | undefined;
  let longitudeSource: 'city' | 'explicit' | undefined;
  let city: string | undefined;

  const explicitLon = numArg(args, 'longitude', false);
  if (explicitLon !== undefined) {
    if (explicitLon < -180 || explicitLon > 180) {
      throw new RangeError(`参数 longitude 超出范围（-180..180）：${explicitLon}`);
    }
    longitude = explicitLon;
    longitudeSource = 'explicit';
  }
  if (typeof args.city === 'string' && args.city.trim()) {
    city = args.city.trim();
    if (longitude === undefined) {
      const found = lookupCityLongitude(city);
      if (found !== undefined) {
        longitude = found;
        longitudeSource = 'city';
      } else {
        warnings.push({ code: 'UNKNOWN_CITY', message: `内置城市表未找到「${city}」，未做经度校正；可改传 longitude` });
      }
    }
  }

  const clockHourRaw = numArg(args, 'clockHour', false);
  const result: ResolvedBirthTime = {
    year, month, day, hour: -1, gender,
    ...(typeof args.name === 'string' && args.name.trim() ? { name: args.name.trim() } : {}),
    ...(longitude !== undefined ? { longitude } : {}),
    timeMeta: {
      mode: clockHourRaw === undefined ? 'shichen-index' : 'clock-time',
      ...(city ? { city } : {}),
      ...(longitude !== undefined ? { longitude, longitudeSource } : {}),
      shichenIndex: -1,
      shichenName: '',
      ...(clockHourRaw === undefined ? {} : { lateZishiRule }),
      dateShiftDays: 0,
      warnings,
    },
  };

  if (clockHourRaw !== undefined) {
    assertInt(clockHourRaw, 'clockHour', 0, 23);
    const clockMinuteRaw = numArg(args, 'clockMinute', false) ?? 0;
    assertInt(clockMinuteRaw, 'clockMinute', 0, 59);

    let minutes = clockHourRaw * 60 + clockMinuteRaw;
    result.timeMeta.inputClock = formatClock(clockHourRaw, clockMinuteRaw);

    // 1986–1991 中国夏令时：钟表时间比标准时间快 1 小时
    const dstWindow = chinaDstWindow(year, month, day);
    if (dstWindow) {
      result.timeMeta.dstWindow = dstWindow;
      if (args.dstAdjust !== false) {
        minutes -= 60;
        result.timeMeta.dstApplied = true;
        warnings.push({
          code: 'CHINA_DST_1986_1991',
          message: `出生日期处于中国夏令时窗口（${dstWindow}），钟表时间已回拨 1 小时至北京时间`,
        });
      } else {
        warnings.push({
          code: 'CHINA_DST_UNADJUSTED',
          message: `出生日期处于中国夏令时窗口（${dstWindow}），但已按 dstAdjust=false 跳过回拨`,
        });
      }
    }

    // 真太阳时：经度时差 + 均时差
    if (longitude !== undefined && args.applyTrueSolarTime !== false) {
      const utcGuess = new Date(utcMs(year, month, day, 0, 0) + minutes * 60000 - 8 * 3600000);
      const eot = equationOfTimeMinutes(utcGuess);
      const lonOffset = (longitude - 120) * 4;
      result.timeMeta.equationOfTimeMinutes = Number(eot.toFixed(2));
      result.timeMeta.longitudeOffsetMinutes = Number(lonOffset.toFixed(2));
      minutes += lonOffset + eot;
    }

    let shift = 0;
    while (minutes < 0) { minutes += 1440; shift -= 1; }
    while (minutes >= 1440) { minutes -= 1440; shift += 1; }
    if (shift !== 0) {
      const [ny, nm, nd] = shiftDate(year, month, day, shift);
      result.year = ny; result.month = nm; result.day = nd;
      result.timeMeta.dateShiftDays = shift;
      warnings.push({
        code: 'SOLAR_DATE_SHIFT',
        message: `真太阳时/夏令时校正后跨日，排盘日期调整为 ${ny}-${nm}-${nd}`,
      });
    }

    const solarHour = Math.floor(minutes / 60);
    const solarMinute = Math.floor(minutes % 60);
    result.timeMeta.trueSolarClock = formatClock(solarHour, solarMinute);

    const rawIndex = clockToShichenIndex(solarHour, solarMinute);
    result.timeMeta.shichenIndex = rawIndex;
    result.timeMeta.shichenName = SHICHEN_NAMES[rawIndex] ?? '?';

    if (rawIndex === 12) {
      result.timeMeta.earlyLateZi = '晚子时';
      warnings.push({
        code: 'LATE_ZISHI',
        message: `晚子时（23:00–23:59），按「${lateZishiRule === 'next-day' ? '归次日' : '归当日'}」口径起盘`,
      });
      if (lateZishiRule === 'next-day') {
        const [ny, nm, nd] = shiftDate(result.year, result.month, result.day, 1);
        result.year = ny; result.month = nm; result.day = nd;
        result.timeMeta.dateShiftDays += 1;
      }
      result.hour = 0;
    } else {
      if (rawIndex === 0) result.timeMeta.earlyLateZi = '早子时';
      result.hour = rawIndex;
    }
  } else {
    const hour = numArg(args, 'hour', true)!;
    if (!Number.isInteger(hour)) {
      throw new RangeError(`非法的时辰序号：${hour}（应为 0-11 的地支索引）`);
    }
    if (hour === 12) {
      if (args.lateZishi === undefined) {
        throw new RangeError('非法的时辰序号：12（应为 0-11 的地支索引；晚子时请传 clockHour=23 或显式设置 lateZishi）');
      }
      result.timeMeta.shichenIndex = 12;
      result.timeMeta.shichenName = '晚子';
      result.timeMeta.earlyLateZi = '晚子时';
      warnings.push({
        code: 'LATE_ZISHI',
        message: `晚子时按「${lateZishiRule === 'next-day' ? '归次日' : '归当日'}」口径起盘`,
      });
      if (lateZishiRule === 'next-day') {
        const [ny, nm, nd] = shiftDate(year, month, day, 1);
        result.year = ny; result.month = nm; result.day = nd;
        result.timeMeta.dateShiftDays = 1;
      }
      result.hour = 0;
    } else if (hour < 0 || hour > 11) {
      throw new RangeError(`非法的时辰序号：${hour}（应为 0-11 的地支索引）`);
    } else {
      result.hour = hour;
      result.timeMeta.shichenIndex = hour;
      result.timeMeta.shichenName = SHICHEN_NAMES[hour] ?? '?';
      if (hour === 0) result.timeMeta.earlyLateZi = '早子时';
    }
  }

  return result;
}
