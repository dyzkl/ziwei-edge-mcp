/**
 * 端侧命理 MCP Server — 共享核心层
 *
 * 本文件承载协议无关的全部业务逻辑：工具集（tools）、提示模板（prompts）、
 * 资源（resources）与 JSON-RPC 分发（dispatch）。stdio 入口（ziwei-mcp-server.ts）
 * 与 HTTP 入口（ziwei-mcp-http.ts）均复用本层，避免两处漂移。
 *
 * 设计约束：
 *   - 不读写 stdin/stdout，不监听端口——纯逻辑层，便于单测与复用。
 *   - dispatch 返回响应对象而非直接写出，由各传输层负责序列化。
 */
import {
  selectCandidates, isPrivacyRequest,
  makePrivacyReport, assertPrivacyCandidates,
  buildInterpretMessages, detectHallucinatedStars,
  listAvailableProviders,
} from '../lib/ziwei/kernel/index';
import { tryProvider, sseTransformStream } from '../lib/ziwei/providers';
import { callWithFallback } from '../lib/ziwei/fallback';
import { providerFailed, providerSucceeded, type Provider } from '../lib/ziwei/providers';
import type { ZiweiChart, BirthInfo } from '../lib/ziwei/types';
import { generateChart } from '../lib/ziwei/algorithm';
import { detectPatterns, synthesizePatterns, getMingGongSummary } from '../lib/ziwei/patterns';
import { resolveBirthTime } from './time';

/** 星曜全集（防幻觉守门用：输出中出现但不在命盘白名单的星曜会被检出） */
const KNOWN_STARS: string[] = [
  '紫微', '天机', '太阳', '武曲', '天同', '廉贞',
  '天府', '太阴', '贪狼', '巨门', '天相', '天梁', '七杀', '破军',
  '左辅', '右弼', '文昌', '文曲', '天魁', '天钺', '禄存', '马',
  '擎羊', '陀罗', '火星', '铃星', '地空', '地劫', '天空', '地网',
];

export const SERVER_INFO = { name: 'ziwei-edge-mcp', version: '0.3.0' };
export const SUPPORTED_PROTOCOL_VERSIONS = [
  '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05',
] as const;

const BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];

// ─────────────────────────── 工具定义 ───────────────────────────

export const TOOLS = [
  {
    name: 'cast_chart',
    description: '根据出生信息排出紫微斗数命盘，返回完整 ZiweiChart 与时间校正元数据 timeMeta。支持钟表时间（clockHour/clockMinute + city 或 longitude）自动换算真太阳时（经度时差 + NOAA/Meeus 均时差）、1986–1991 中国夏令时回拨预警与早/晚子时口径；也兼容旧参数 hour（0-11 时辰索引）。非法公历日期与越界时辰会被拒绝。',
    inputSchema: {
      type: 'object',
      properties: {
        year: { type: 'number', description: '公历年，如 1990' },
        month: { type: 'number', description: '公历月 1-12' },
        day: { type: 'number', description: '公历日 1-31' },
        hour: { type: 'number', description: '时辰地支索引 0-11（子=0, 丑=1, ... 亥=11）；与 clockHour 二选一，旧参数兼容' },
        clockHour: { type: 'number', description: '钟表小时 0-23（推荐；与 clockMinute 配合，自动判定真太阳时与早/晚子时）' },
        clockMinute: { type: 'number', description: '钟表分钟 0-59，默认 0（仅 clockHour 模式生效）', default: 0 },
        city: { type: 'string', description: '出生城市名（从内置城市经度表解析经度；优先级低于 longitude）' },
        gender: { type: 'string', enum: ['male', 'female'], description: '性别' },
        name: { type: 'string', description: '命主姓名（可选）' },
        longitude: { type: 'number', description: '出生地经度 -180..180，东经为正（可选，用于真太阳时校正）' },
        applyTrueSolarTime: { type: 'boolean', description: 'clockHour 模式下是否启用真太阳时校正，默认 true', default: true },
        dstAdjust: { type: 'boolean', description: '1986–1991 中国夏令时窗口是否自动回拨 1 小时，默认 true', default: true },
        lateZishi: { type: 'string', enum: ['next-day', 'current-day'], description: '晚子时（23:00–23:59）归次日或归当日，默认 next-day' },
      },
      required: ['year', 'month', 'day', 'gender'],
    },
  },
  {
    name: 'chart_brief',
    description: '返回命盘的轻量速览：命宫主星、五行局、命宫地支、当前大限、本命四化、十二宫主星分布。约 1KB，适合在解读前快速掌握命盘结构、节省 token。',
    inputSchema: {
      type: 'object',
      properties: {
        chart: { type: 'object', description: 'ZiweiChart 命盘对象（由 cast_chart 产出）' },
      },
      required: ['chart'],
    },
  },
  {
    name: 'detect_patterns',
    description: '识别命盘格局（如君臣庆会、机月同梁、禄马交驰等），返回格局名、等级、描述、涉及宫位与成立条件，并附格局合成分析。',
    inputSchema: {
      type: 'object',
      properties: {
        chart: { type: 'object', description: 'ZiweiChart 命盘对象' },
        withSynthesis: { type: 'boolean', description: '是否返回格局合成分析文本，默认 true', default: true },
      },
      required: ['chart'],
    },
  },
  {
    name: 'privacy_report',
    description: '检查端侧隐私运行环境：候选池是否含云端、本地 Ollama 是否可用、隐私模式是否可安全启用。',
    inputSchema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'list_providers',
    description: '列出当前可用的解读 Provider（key/名称/模型/是否本地）。',
    inputSchema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'interpret',
    description: '对紫微斗数命盘做 AI 解读。privacy=true 时强制仅本地 Ollama 且跳过缓存；输出经防幻觉守门校验。',
    inputSchema: {
      type: 'object',
      properties: {
        chart: { type: 'object', description: 'ZiweiChart 命盘对象' },
        question: { type: 'string', description: '用户提问' },
        privacy: { type: 'boolean', description: '隐私模式：仅本地推理，数据不出本机', default: false },
        provider: { type: 'string', description: '指定模型 key；默认 auto', default: 'auto' },
        year: { type: 'number', description: '当前年份（用于流年四化解析）' },
      },
      required: ['chart', 'question'],
    },
  },
];

// ─────────────────────────── 工具实现 ───────────────────────────

/** 累积 SSE 流中的 delta.text 为完整文本 */
async function collectStreamText(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n');
      buffer = parts.pop() ?? '';
      for (const line of parts) {
        const t = line.trim();
        if (t.indexOf(':') !== 4) continue;
        const payload = t.slice(5).trim();
        if (payload === '[DONE]') continue;
        try {
          const obj = JSON.parse(payload);
          const text = obj?.delta?.text;
          if (typeof text === 'string') full += text;
        } catch { /* skip */ }
      }
    }
  } finally {
    reader.releaseLock?.();
  }
  return full;
}

/** 容错获取命盘参数（chart_brief / detect_patterns / interpret 共用） */
function requireChart(args: Record<string, unknown>): ZiweiChart {
  const chart = args.chart as ZiweiChart | undefined;
  if (!chart || typeof chart !== 'object' || !Array.isArray(chart.palaces)) {
    throw new Error('缺少有效命盘数据（chart.palaces 必须为数组）');
  }
  return chart;
}

/**
 * 命盘速览：命宫主星 + 五行局 + 命宫地支 + 当前大限 + 本命四化 + 十二宫主星分布。
 * 纯结构化，不调用任何模型，输出体积约 1KB。
 */
function handleChartBrief(args: Record<string, unknown>): Record<string, unknown> {
  const chart = requireChart(args);
  const mingPalace = chart.palaces.find(p => p.branch === chart.mingGongBranch);
  const mingSummary = getMingGongSummary(chart);
  const currentDaXian = chart.daXians?.find(
    dx => chart.currentAge >= dx.startAge && chart.currentAge <= dx.endAge,
  );

  const palaces = chart.palaces
    .slice()
    .sort((a, b) => a.branch - b.branch)
    .map(p => ({
      name: p.name,
      branch: p.branch,
      branchName: BRANCHES[p.branch] ?? '?',
      majorStars: p.stars.filter(s => s.type === 'major').map(s => s.name),
      siHua: p.stars.filter(s => s.siHua).map(s => `${s.name}化${s.siHua}`),
      isEmpty: p.isEmpty ?? false,
      daXianAge: p.daXianAge,
      isCurrentDaXian: p.isCurrentDaXian ?? false,
    }));

  const liunianInfo = chart.lunarInfo
    ? {
        yearStem: STEMS[chart.lunarInfo.yearStem] ?? '?',
        yearBranch: BRANCHES[chart.lunarInfo.yearBranch] ?? '?',
        isLeapMonth: chart.lunarInfo.isLeapMonth,
      }
    : undefined;

  return {
    brief: {
      mingGong: {
        branch: chart.mingGongBranch,
        branchName: BRANCHES[chart.mingGongBranch] ?? '?',
        palaceName: mingPalace?.name,
        majorStars: mingSummary.stars,
        keywords: mingSummary.keywords,
        nature: mingSummary.nature,
      },
      shenGongBranch: chart.shenGongBranch,
      wuxingJuName: chart.wuxingJuName,
      ziweiPos: chart.ziweiPos,
      currentAge: chart.currentAge,
      currentDaXian: currentDaXian
        ? { startAge: currentDaXian.startAge, endAge: currentDaXian.endAge, palaceName: currentDaXian.palaceName }
        : undefined,
      liunian: liunianInfo,
      palaces,
    },
  };
}

/**
 * 格局识别：复用 lib/ziwei/patterns.ts 的 detectPatterns（十余种格局规则）。
 * 可选附带 synthesizePatterns 的合成定性文本。
 */
function handleDetectPatterns(args: Record<string, unknown>): Record<string, unknown> {
  const chart = requireChart(args);
  const withSynthesis = args.withSynthesis !== false;
  const patterns = detectPatterns(chart);
  const synthesis = withSynthesis ? synthesizePatterns(patterns) : '';
  return {
    count: patterns.length,
    patterns,
    synthesis: synthesis || undefined,
  };
}

/**
 * 起盘：解析出生时间（真太阳时 / 早晚子 / DST 预警）并生成完整 ZiweiChart。
 * generateChart 内部 assertValidBirthInput 会拒绝非法公历日期（如 2/30）、
 * 越界时辰（>11）与非法性别，避免 iztro 静默滚盘。
 */
function handleCastChart(args: Record<string, unknown>): { chart: ZiweiChart; timeMeta: unknown } {
  const resolved = resolveBirthTime(args);
  const birthInfo: BirthInfo = {
    year: resolved.year,
    month: resolved.month,
    day: resolved.day,
    hour: resolved.hour,
    gender: resolved.gender,
  };
  if (resolved.name) birthInfo.name = resolved.name;
  if (resolved.longitude !== undefined) birthInfo.longitude = resolved.longitude;

  const chart = generateChart(birthInfo);
  return { chart, timeMeta: resolved.timeMeta };
}

async function handleInterpret(
  args: Record<string, unknown>,
): Promise<{ text: string; meta: Record<string, unknown> }> {
  const privacy = isPrivacyRequest(args);
  const question = typeof args.question === 'string' ? args.question : '';
  const chart = requireChart(args);

  let selection;
  if (privacy) {
    selection = selectCandidates({ kind: 'privacy' });
  } else if (args.provider && args.provider !== 'auto') {
    selection = selectCandidates({ kind: 'explicit', providerKey: String(args.provider) });
  } else {
    selection = selectCandidates({ kind: 'auto', lastUserMessage: question, ollamaHot: false });
  }
  if (!selection.ok) throw new Error(selection.error ?? '候选选择失败');

  const candidates: Provider[] = selection.candidates;
  if (privacy) assertPrivacyCandidates(candidates);

  const built = buildInterpretMessages(
    chart,
    [{ role: 'user', content: question }],
    typeof args.year === 'number' ? args.year : new Date().getFullYear(),
  );

  const attempt = await callWithFallback(
    candidates,
    async (provider) => {
      const r = await tryProvider(provider, built.messages);
      return r.ok ? { ok: true as const, value: r.body } : { ok: false as const, error: r.error };
    },
    {
      onFail: (p, e) => providerFailed(p, e),
      onSuccess: (p) => providerSucceeded(p),
    },
  );
  if (!attempt.ok) throw new Error('所有 Provider 均失败：' + attempt.errors.join(' | '));

  const used = candidates[attempt.index];
  const rawStream = sseTransformStream(attempt.value);
  const fullText = await collectStreamText(rawStream);

  const hallucinations = detectHallucinatedStars(fullText, built.allowedStars, KNOWN_STARS);
  return {
    text: fullText,
    meta: {
      provider: used.key,
      privacy,
      targetYear: built.targetYear,
      hallucinatedStars: hallucinations,
      hallucinationGuard: hallucinations.length === 0 ? 'pass' : 'warn',
    },
  };
}

export async function handleToolCall(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case 'cast_chart':
      return handleCastChart(args);
    case 'chart_brief':
      return handleChartBrief(args);
    case 'detect_patterns':
      return handleDetectPatterns(args);
    case 'privacy_report':
      return makePrivacyReport();
    case 'list_providers':
      return listAvailableProviders();
    case 'interpret': {
      const res = await handleInterpret(args);
      return { ...res, content: [{ type: 'text', text: res.text }] };
    }
    default:
      throw new Error(`未知工具: ${name}`);
  }
}

// ─────────────────────────── 提示模板 ───────────────────────────

export const PROMPTS = [
  {
    name: 'ziwei_reading',
    description: '紫微斗数完整解读工作流：起盘 → 速览 → 格局 → 解读 → 输出。适合一次性完成一张盘的全面分析。',
    arguments: [
      { name: 'birth', description: '出生信息：公历年月日、时辰地支索引 0-11、性别（male/female）', required: true },
      { name: 'question', description: '用户最关心的问题（可选，默认全盘分析）', required: false },
    ],
  },
  {
    name: 'liunian_forecast',
    description: '流年运势分析：在已有命盘上，聚焦指定年份的流年四化与当年起伏，严格分层表述。',
    arguments: [
      { name: 'year', description: '目标年份，如 2026', required: true },
      { name: 'question', description: '关注方向（事业/财运/感情等，可选）', required: false },
    ],
  },
  {
    name: 'pattern_analysis',
    description: '格局专项分析：识别命盘格局并逐一说明成立条件、破格风险与古籍出处。',
    arguments: [
      { name: 'chart_source', description: '命盘来源说明（如上一步 cast_chart 的结果）', required: true },
    ],
  },
];

const HARD_CONSTRAINTS = [
  '硬约束 1（防幻觉）：只能引用命盘真实存在的星曜，不得编造；interpret 返回 meta.hallucinationGuard=warn 时必须在回复中显式标注并列出 hallucinatedStars。',
  '硬约束 2（四化分层）：本命四化（终身）、大限四化（十年）、流年四化（当年）三类严禁混述，表述必须带层级标签。',
  '硬约束 3（隐私承诺）：privacy=true 时全程仅本机 Ollama 推理，数据不出本机；未调用 privacy_report 前不得承诺隐私安全。',
].join('\n');

export function handlePromptGet(
  name: string,
  args: Record<string, unknown>,
): { description: string; messages: Array<{ role: string; content: { type: string; text: string } }> } {
  const ask = (k: string): string => (typeof args[k] === 'string' ? String(args[k]) : '');

  if (name === 'ziwei_reading') {
    const birth = ask('birth') || '（用户未提供，请先向用户询问）';
    const question = ask('question') || '请做全盘分析：性格特质、事业方向、财富格局、感情模式';
    return {
      description: '紫微斗数完整解读工作流',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              '请按以下工作流完成紫微斗数命盘解读：',
              `【出生信息】${birth}`,
              `【用户问题】${question}`,
              '',
              '步骤 1：调用 cast_chart 排出命盘（时辰需为地支索引 0-11：子=0 … 亥=11）。',
              '步骤 2：调用 chart_brief 获取速览，调用 detect_patterns 识别格局——这两步的结论是事实底盘。',
              '步骤 3：调用 interpret 获取 AI 解读，必须检查 meta.hallucinationGuard。',
              '步骤 4：按【结论定性】【核心分析】【格局说明】【当前运势】【实际建议】分段输出。',
              '',
              HARD_CONSTRAINTS,
              '',
              '末尾固定附上：「命理内容属传统文化参考，不构成医疗、投资、法律建议。」',
            ].join('\n'),
          },
        },
      ],
    };
  }

  if (name === 'liunian_forecast') {
    const year = ask('year') || String(new Date().getFullYear());
    const question = ask('question') || '整体流年运势';
    return {
      description: `${year} 年流年运势分析`,
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              `请分析 ${year} 年流年运势（关注方向：${question}）。`,
              '',
              '步骤 1：若尚无命盘，先调用 cast_chart；已有命盘则直接复用（不要重复起盘）。',
              `步骤 2：调用 interpret，question 中明确写明年份，并传 year=${year}。`,
              '步骤 3：输出时必须把【本命四化】与【流年四化】分列表述，严禁混为一谈。',
              '',
              HARD_CONSTRAINTS,
              '',
              '末尾固定附上免责声明。',
            ].join('\n'),
          },
        },
      ],
    };
  }

  if (name === 'pattern_analysis') {
    const src = ask('chart_source') || '上一步 cast_chart 的结果';
    return {
      description: '命盘格局专项分析',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              `请对命盘做格局专项分析（命盘来源：${src}）。`,
              '',
              '步骤 1：调用 detect_patterns，取回 patterns 与 synthesis。',
              '步骤 2：逐格局说明：名称、等级（excellent/good/neutral/caution）、成立条件、破格风险、古籍出处。',
              '步骤 3：结合 synthesis 给出综合定性，不要孤立看待单个格局。',
              '',
              HARD_CONSTRAINTS,
              '',
              '末尾固定附上免责声明。',
            ].join('\n'),
          },
        },
      ],
    };
  }

  throw new Error(`未知提示模板: ${name}`);
}

// ─────────────────────────── 资源 ───────────────────────────

const RES_CHART_SCHEMA = [
  '# ZiweiChart 结构',
  '',
  '顶层：birthInfo（出生信息）、lunarInfo（农历，含 yearStem/yearBranch 索引）、',
  'mingGongBranch（命宫地支 0-11）、shenGongBranch（身宫）、wuxingJu / wuxingJuName（五行局）、',
  'ziweiPos（紫微位置）、palaces（十二宫）、daXians（大限序列）、currentAge（虚岁）、currentDaXianIndex。',
  '',
  'Palace：branch（地支 0-11）、stem（天干 0-9）、name（宫名）、stars（星曜）、',
  'daXianAge（[起,止] 虚岁）、isCurrentDaXian、isMingGong、isShenGong、',
  'oppositeBranch（对宫，恒为 (branch+6)%12）、isEmpty（是否空宫）、',
  'borrowedFromBranch / borrowedFromName / borrowedStars（空宫借对宫的结构化字段）。',
  '',
  'Star：name、type（major/minor/lucky/sha）、brightness（三档 bright/normal/dim，解读用）、',
  'brightness7（七档 庙旺得利平不陷，仅 UI 显示用）、siHua（禄/权/科/忌）。',
  '',
  'DaXian：startAge / endAge（虚岁）、palaceBranch、palaceName、stemIndex / stemName（宫干）、',
  'siHua: { lu, quan, ke, ji }。',
  '',
  '关键口径：',
  '- currentAge 用虚岁（公历年差 + 1），与 iztro 大限区间一致。',
  '- 空宫借对宫主星分析，直接读 borrowedStars，不要从文本反查。',
  '- brightness（三档）参与解读与格局判断；brightness7（七档）仅供显示。',
].join('\n');

const RES_LIUNIAN_RULES = [
  '# 四化分层判定规则',
  '',
  '三层级定义：',
  '1. 本命四化 — 出生年干（lunarInfo.yearStem）决定，终身静态。数据来自 chart.palaces[].stars[].siHua。',
  '2. 大限四化 — 大限宫宫干（daXian.stemIndex）决定，十年一换。数据来自 chart.daXians[].siHua。',
  '3. 流年四化 — 目标年份年干决定，当年有效。由 interpret 自动注入。',
  '',
  '违规 vs 合规：',
  '- 错误写法：化忌在命宫，所以你一生……',
  '- 正确写法：本命四化的化忌落在命宫，主一生……',
  '- 错误写法：你的化禄是武曲，今年财运好',
  '- 正确写法：本命四化化禄在武曲；另据 2026 流年四化，……',
  '',
  '自动判定：内核 checkSiHuaLayers 会在出现两个及以上层级且无层级标签时判定为疑似混淆。',
  '注入机制：interpret 内部按年解析目标年份 → 查流年四化 → 注入 system prompt，',
  '并附强制声明「此为流年四化，仅作用于 YYYY 当年，与本命四化相互独立，必须分列表述」。',
].join('\n');

const RES_WORKFLOW = [
  '# 推荐工作流',
  '',
  '1. 收集信息：公历年月日 + 时辰地支索引 0-11 + 性别。缺项先补问，严禁猜测。',
  '2. cast_chart 起盘 → 得到 chart。',
  '3. chart_brief 速览 + detect_patterns 格局 → 事实底盘。',
  '4. interpret 解读 → 必查 meta.hallucinationGuard（pass 正常 / warn 需标注）。',
  '5. 按【结论定性】【核心分析】【格局说明】【当前运势】【实际建议】输出 + 免责声明。',
  '',
  '工具清单：cast_chart / chart_brief / detect_patterns / interpret / privacy_report / list_providers。',
].join('\n');

export const RESOURCES = [
  {
    uri: 'ziwei://docs/chart-schema',
    name: '命盘结构说明',
    description: 'ZiweiChart 全字段含义、空宫借对宫规则、三档与七档亮度口径辨析',
    mimeType: 'text/markdown',
  },
  {
    uri: 'ziwei://docs/liunian-rules',
    name: '四化分层规则',
    description: '本命/大限/流年四化的层级定义、违规与合规写法对照、自动判定逻辑',
    mimeType: 'text/markdown',
  },
  {
    uri: 'ziwei://docs/workflow',
    name: '推荐工作流',
    description: '五步工作流与六个工具的编排顺序',
    mimeType: 'text/markdown',
  },
];

export function handleResourceRead(uri: string): { contents: Array<{ uri: string; mimeType: string; text: string }> } {
  switch (uri) {
    case 'ziwei://docs/chart-schema':
      return { contents: [{ uri, mimeType: 'text/markdown', text: RES_CHART_SCHEMA }] };
    case 'ziwei://docs/liunian-rules':
      return { contents: [{ uri, mimeType: 'text/markdown', text: RES_LIUNIAN_RULES }] };
    case 'ziwei://docs/workflow':
      return { contents: [{ uri, mimeType: 'text/markdown', text: RES_WORKFLOW }] };
    default:
      throw new Error(`未知资源: ${uri}`);
  }
}

// ─────────────────────────── JSON-RPC 分发 ───────────────────────────

export interface RpcResponse {
  jsonrpc: '2.0';
  id: unknown;
  result?: unknown;
  error?: { code: number; message: string };
}

/**
 * 协议无关的 JSON-RPC 分发：返回响应对象，由传输层负责写出。
 * 通知类消息（notifications/*，无响应语义）返回 null。
 */
export async function dispatch(msg: Record<string, unknown>): Promise<RpcResponse | null> {
  const id = msg.id ?? null;
  const method = typeof msg.method === 'string' ? msg.method : '';

  if (method.startsWith('notifications/')) return null;
  if (!method) {
    return { jsonrpc: '2.0', id, error: { code: -32600, message: '无效请求：缺少 method' } };
  }

  try {
    switch (method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: (() => {
              const requested = typeof msg.params === 'object' && msg.params !== null
                ? (msg.params as Record<string, unknown>).protocolVersion
                : undefined;
              return typeof requested === 'string'
                && (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
                ? requested
                : SUPPORTED_PROTOCOL_VERSIONS[0];
            })(),
            capabilities: { tools: {}, prompts: {}, resources: {} },
            serverInfo: SERVER_INFO,
          },
        };
      case 'ping':
        return { jsonrpc: '2.0', id, result: {} };
      case 'tools/list':
        return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
      case 'tools/call': {
        const params = (msg.params ?? {}) as { name?: string; arguments?: Record<string, unknown> };
        if (!params.name) {
          return { jsonrpc: '2.0', id, error: { code: -32602, message: '缺少工具名 name' } };
        }
        const result = await handleToolCall(params.name, params.arguments ?? {});
        return { jsonrpc: '2.0', id, result };
      }
      case 'prompts/list':
        return { jsonrpc: '2.0', id, result: { prompts: PROMPTS } };
      case 'prompts/get': {
        const params = (msg.params ?? {}) as { name?: string; arguments?: Record<string, unknown> };
        if (!params.name) {
          return { jsonrpc: '2.0', id, error: { code: -32602, message: '缺少提示模板名 name' } };
        }
        return { jsonrpc: '2.0', id, result: handlePromptGet(params.name, params.arguments ?? {}) };
      }
      case 'resources/list':
        return { jsonrpc: '2.0', id, result: { resources: RESOURCES } };
      case 'resources/read': {
        const params = (msg.params ?? {}) as { uri?: string };
        if (!params.uri) {
          return { jsonrpc: '2.0', id, error: { code: -32602, message: '缺少资源 uri' } };
        }
        return { jsonrpc: '2.0', id, result: handleResourceRead(params.uri) };
      }
      default:
        return { jsonrpc: '2.0', id, error: { code: -32601, message: `未知方法: ${method}` } };
    }
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
    };
  }
}
