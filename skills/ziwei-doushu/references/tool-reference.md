# MCP 工具参考（ziwei-edge）

本服务器实现 stdio 与 Streamable HTTP 双传输；支持 MCP 协议版本 `2025-11-25` / `2025-06-18` / `2025-03-26` / `2024-11-05`（按客户端请求协商），实现 `initialize` / `ping` / `tools/list` / `tools/call` / `prompts/*` / `resources/*`。

---

## 1. cast_chart 起盘

根据出生信息排出紫微斗数命盘。**这是整个流程的前置步骤。**

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| year | number | ✅ | 公历年，如 1990 |
| month | number | ✅ | 公历月 1-12 |
| day | number | ✅ | 公历日 1-31 |
| hour | number | ⚠️ | 时辰地支索引 0-11（子=0 … 亥=11）；与 clockHour 二选一，旧参数兼容 |
| clockHour | number | ⚠️ | 钟表小时 0-23（推荐；与 clockMinute 配合，自动判定真太阳时与早/晚子时） |
| clockMinute | number | ❌ | 钟表分钟 0-59，默认 0（仅 clockHour 模式生效） |
| city | string | ❌ | 出生城市名（从内置城市经度表解析经度；优先级低于 longitude） |
| gender | string | ✅ | `male` / `female` |
| name | string | ❌ | 命主姓名 |
| longitude | number | ❌ | 出生地经度 -180..180，东经为正（真太阳时校正） |
| applyTrueSolarTime | boolean | ❌ | clockHour 模式下是否启用真太阳时校正，默认 true |
| dstAdjust | boolean | ❌ | 1986–1991 中国夏令时窗口是否自动回拨 1 小时，默认 true |
| lateZishi | string | ❌ | 晚子时归次日 `next-day`（默认）或归当日 `current-day` |

**返回**：`{ chart: ZiweiChart, timeMeta: { mode, inputClock, city, longitude, longitudeSource, equationOfTimeMinutes, longitudeOffsetMinutes, trueSolarClock, dstApplied, dstWindow, shichenIndex, shichenName, earlyLateZi, lateZishiRule, dateShiftDays, warnings[] } }`

**真太阳时口径**：经度时差 `(longitude - 120) × 4` 分钟 + NOAA/Meeus 均时差；1986–1991 中国夏令时窗口按官方日期回拨 1 小时（并给出 `CHINA_DST_1986_1991` 预警）；早子 00:00–00:59 为索引 0，晚子 23:00–23:59 为索引 12，默认归次日。

**错误情形**（均由 `assertValidBirthInput` 拦截，JSON-RPC error 返回）：

- 非法公历日期（如 2/30、4/31、非闰年 2/29）→ `非法的公历日期：YYYY-M-D`
- 越界时辰（<0 或 >11）→ `非法的时辰序号：N（应为 0-11 的地支索引）`
- 非法性别 → `参数 gender 必须为 'male' 或 'female'`

---

## 2. chart_brief 命盘速览

返回命盘的轻量速览，约 1KB，适合在解读前快速掌握结构、节省 token。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| chart | object | ✅ | ZiweiChart（由 cast_chart 产出） |

**返回结构**：

```
{ brief: {
    mingGong: { branch, branchName, palaceName, majorStars[], keywords[], nature },
    shenGongBranch,
    wuxingJuName,
    ziweiPos,
    currentAge,
    currentDaXian: { startAge, endAge, palaceName } | undefined,
    liunian: { yearStem, yearBranch, isLeapMonth } | undefined,
    palaces: [{ name, branch, branchName, majorStars[], siHua[], isEmpty, daXianAge, isCurrentDaXian }]
} }
```

---

## 3. detect_patterns 格局识别

识别命盘格局并附合成定性。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| chart | object | ✅ | ZiweiChart |
| withSynthesis | boolean | ❌ | 是否返回合成定性文本，默认 true |

**返回**：

```
{ count, patterns: [{ name, level, description, palaces[], conditions, source }], synthesis? }
```

`level` 取值：`excellent` / `good` / `neutral` / `caution`。

典型格局：君臣庆会、府相朝垣、机月同梁、紫微入命、双禄朝垣、禄马交驰、铃贪格、辅弼同会。

---

## 4. interpret 命盘解读

对命盘做 AI 解读。

| 字段 | 类型 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| chart | object | ✅ | — | ZiweiChart |
| question | string | ✅ | — | 用户提问 |
| privacy | boolean | ❌ | false | 隐私模式：仅本地 Ollama，跳过缓存 |
| provider | string | ❌ | `auto` | 指定模型 key（`auto`/`deepseek`/`zhipu-glm-4`/`ark-huoshan`/`ollama-7b`/`ollama-3b`） |
| year | number | ❌ | 当前年 | 流年四化目标年份 |

**返回**：

```
{ text, meta: { provider, privacy, targetYear, hallucinatedStars[], hallucinationGuard }, content: [{ type: 'text', text }] }
```

- `hallucinationGuard`: `pass`（无幻觉星曜）或 `warn`（检出编造星曜，见 `hallucinatedStars`）
- 收到 `warn` 时必须在回复中显式标注，并列出被检出的星曜

---

## 5. privacy_report 隐私环境自检

无入参。**返回**：

```
{ privacyAvailable, hasCloudCandidate, isCloudEnv, disabled[], localKeys[], warnings[] }
```

`privacyAvailable=false` 时，调 `interpret(privacy=true)` 会失败。

---

## 6. list_providers 可用模型

无入参。**返回**：`[{ key, name, model, local }]`

---

## 环境变量

| 变量 | 作用 |
|---|---|
| `IS_CLOUD` | `false` 时可用隐私模式；`true` 时本地 Ollama 被剔除，隐私请求被拒 |
| `OLLAMA_BASE_URL` | Ollama 原生端点（结尾 `/v1` 自动剥离后拼 `/api/chat`） |
| `OLLAMA_MODEL` | 隐私主候选模型 |
| `OLLAMA_MODEL_BACKUP` | 隐私备候选模型 |
| `DISABLE_PROVIDERS` | 逗号分隔禁用云端 provider |
