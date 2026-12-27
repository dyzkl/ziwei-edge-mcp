---
name: ziwei-doushu
description: 紫微斗数命盘排盘与解读。当用户提供出生年月日时与性别，希望查看命盘、分析命宫/事业/婚姻/财运，或询问流年运势、大限走向时使用。支持端侧隐私模式（数据不出本机）。触发词：紫微斗数、命盘、排盘、十二宫、四化、大限、流年、命宫、格局。
---

# 紫微斗数排盘解读

依据 iztro 2.5.8 排盘引擎与倪海厦《天纪》体系进行解读。所有能力通过本项目的端侧 MCP Server（`ziwei-edge`）提供。

## 前置信息（缺一不可）

| 字段 | 说明 |
|---|---|
| 年 / 月 / 日 | **公历**出生日期 |
| 时辰 | 需换算为地支索引 0-11（子=0, 丑=1, 寅=2, 卯=3, 辰=4, 巳=5, 午=6, 未=7, 申=8, 酉=9, 戌=10, 亥=11） |
| 性别 | `male` 或 `female` |
| 钟表小时 / 分钟（推荐） | `clockHour`（0-23）与 `clockMinute`（0-59，默认 0）；提供后自动换算真太阳时并判定早/晚子时 |
| 出生城市 / 经度（可选） | `city` 从内置城市经度表解析；`longitude` 显式指定东经度数，优先级高于 `city` |

**时辰换算示例**：早上 8 点 → 辰时 → 4；中午 12 点 → 午时 → 6；晚上 23 点后的子时属夜子时（边界情形，本体系默认按钟表 23 点换日）。

> 信息不全时**先向用户补问**，严禁猜测或编造出生信息。

## 可用工具

| 工具 | 用途 | 何时调用 |
|---|---|---|
| `cast_chart` | 出生信息 → 完整 ZiweiChart | 流程第 1 步，必调 |
| `chart_brief` | 命盘速览（约 1KB） | 流程第 2 步，建议调 |
| `detect_patterns` | 格局识别 + 合成定性 | 流程第 2 步，建议调 |
| `interpret` | AI 解读命盘 | 流程第 3 步，必调 |
| `privacy_report` | 检查端侧隐私环境 | 用户关心数据安全时 |
| `list_providers` | 列出可用模型 | 需要指定模型时 |

详细入参/出参见 `references/tool-reference.md`。

## 工作流（按序执行）

```
步骤 1｜收集信息
  确认：公历年月日、时辰地支索引、性别
  缺任一项 → 向用户补问，不要猜

步骤 2｜起盘
  优先：cast_chart({ year, month, day, clockHour, clockMinute?, city?, gender })
  兼容：cast_chart({ year, month, day, hour, gender, longitude? })
  → 得到 { chart, timeMeta }，后续所有步骤都基于 chart
  必须检查 timeMeta.warnings：
    CHINA_DST_1986_1991 / CHINA_DST_UNADJUSTED：夏令时口径提示
    SOLAR_DATE_SHIFT：真太阳时跨日，排盘日期已调整
    LATE_ZISHI：晚子时按 next-day（默认）或 current-day 归日
    UNKNOWN_CITY：城市未命中，需补问 longitude

步骤 3｜速览与格局（省 token 的关键一步）
  chart_brief({ chart })
  → 命宫主星 / 五行局 / 当前大限 / 十二宫主星分布
  detect_patterns({ chart })
  → 格局清单 + 合成定性
  把这两步的结论作为解读的「事实底盘」，不要凭印象发挥

步骤 4｜解读
  interpret({ chart, question, privacy, provider, year })
  → 返回 { text, meta }
  必须检查 meta.hallucinationGuard：
     pass → 正常输出
     warn → 在回复中显式标注「⚠️ 检测到非命盘星曜，结论已打折扣」
            并列出 meta.hallucinatedStars

步骤 5｜输出
  按 interpret 返回的【结论定性】【核心分析】【格局说明】【当前运势】【实际建议】
  分段组织，不要二次改写星曜名称，不要补充命盘外的星曜
  末尾追加免责声明
```

## 三条硬约束

### 1. 防幻觉

**只允许引用命盘真实存在的星曜。** `chart_brief` 的 `palaces[].majorStars` 与 `interpret` 的 `meta.hallucinatedStars` 是判据。宁可少说，不许编。

### 2. 四化分层

本命四化（终身静态）、大限四化（十年）、流年四化（当年）**三类严禁混述**。表述时必须带层级标签，如「本命四化化忌为…」「2026 年流年四化化忌为…」。

### 3. 隐私承诺

用户询问数据安全时，说明：`privacy=true` 时全程仅本机 Ollama 推理，**数据不出本机**；云端部署环境（`IS_CLOUD=true`）不支持隐私模式，会直接拒绝请求。

## 常用提问场景

| 用户说 | 建议的 question 写法 |
|---|---|
| 我的命宫怎么样 | 请分析我的命宫主星与性格特征 |
| 我今年（2026）运势如何 | 请分析 2026 年流年运势，注意分列流年四化 |
| 我适合什么工作 | 请从命宫与官禄宫分析事业方向 |
| 我的婚姻 | 请分析夫妻宫与感情模式 |
| 我命盘有哪些格局 | 先调 detect_patterns，再让 interpret 结合格局解读 |

## 免责声明（每次输出末尾必附）

> 命理内容属传统文化参考，不构成医疗、投资、法律建议。

## 延伸阅读

- `references/tool-reference.md` — 6 个工具的完整入参/出参
- `references/chart-schema.md` — ZiweiChart 结构与田野含义
- `references/liunian-rules.md` — 四化分层判定规则
- `examples/basic-reading.md` — 例：1990 年女命问 2026 运势
- `examples/privacy-reading.md` — 例：端侧隐私模式解读
