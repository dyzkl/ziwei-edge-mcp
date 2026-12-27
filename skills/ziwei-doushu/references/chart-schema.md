# ZiweiChart 结构说明

`cast_chart` 返回的 `chart` 对象完整结构。类型定义见 `lib/ziwei/types.ts`。

---

## 顶层字段

| 字段 | 类型 | 含义 |
|---|---|---|
| birthInfo | BirthInfo | 出生信息（输入回显） |
| lunarInfo | LunarInfo | 农历信息（含年干年支索引） |
| mingGongBranch | number | **命宫地支索引** 0-11（子=0 … 亥=11） |
| shenGongBranch | number | 身宫地支索引 |
| wuxingJu | number | 五行局数（2/3/4/5/6） |
| wuxingJuName | string | 五行局名，如「土五局」「水二局」 |
| ziweiPos | number | 紫微星所在地支索引 |
| palaces | Palace[] | 十二宫（按地支 0-11） |
| daXians | DaXian[] | 大限序列（按起始年龄升序） |
| currentAge | number | 当前虚岁 |
| currentDaXianIndex | number | 当前大限在 daXians 中的索引 |

> **注意**：`currentAge` 用**虚岁**（公历年差 + 1），与 iztro 的大限区间口径一致。

---

## Palace（宫位）

| 字段 | 类型 | 含义 |
|---|---|---|
| branch | number | 地支索引 0-11 |
| stem | number | 天干索引 0-9 |
| name | string | 宫名（命宫/兄弟/夫妻/子女/财帛/疾厄/迁移/交友/官禄/田宅/福德/父母） |
| stars | Star[] | 星曜数组 |
| daXianAge | [number, number] | 该宫大限年龄区间 |
| isCurrentDaXian | boolean | 是否当前大限所在宫 |
| isMingGong | boolean | 是否命宫 |
| isShenGong | boolean | 是否身宫 |
| oppositeBranch | number | 对宫地支索引（恒为 `(branch+6)%12`） |
| isEmpty | boolean | 是否空宫（无主星） |
| borrowedFromBranch | number | 空宫时借自哪个宫 |
| borrowedFromName | string | 空宫时借自的宫名 |
| borrowedStars | string[] | 空宫时借到的对宫主星名 |

**空宫规则**：无主星时借对宫主星分析。`borrowedStars` 已结构化给出，不要自行从文本反查。

---

## Star（星曜）

| 字段 | 类型 | 含义 |
|---|---|---|
| name | string | 星名 |
| type | `major` \| `minor` \| `lucky` \| `sha` | 主星 / 杂曜 / 吉星 / 煞星 |
| brightness | `bright` \| `normal` \| `dim` | 三档亮度（解读逻辑用） |
| brightness7 | `庙`\|`旺`\|`得`\|`利`\|`平`\|`不`\|`陷` | 七档原生亮度（**仅 UI 显示口径**） |
| siHua | `禄`\|`权`\|`科`\|`忌` | 该星在命盘中的四化标记 |

---

## DaXian（大限）

| 字段 | 类型 | 含义 |
|---|---|---|
| startAge / endAge | number | 起止虚岁 |
| palaceBranch | number | 所在宫的地支 |
| palaceName | string | 所在宫名 |
| stemIndex / stemName | number / string | 宫干（用于大限四化） |
| siHua | DaXianSiHua | 该大限的四化：{ lu, quan, ke, ji } |

---

## 四化口径

- **本命四化**：由 `lunarInfo.yearStem` 决定，终身静态
- **大限四化**：由大限宫的**宫干**决定，十年一换
- **流年四化**：由目标年份年干决定，当年有效

三者必须分列表述，严禁混为一谈。

---

## 亮度口径辨析

- `brightness`（三档）：`庙`/`旺` → bright；`陷`/`不` → dim；其余 → normal。**解读与格局判断用这个。**
- `brightness7`（七档）：iztro 2.5.8 原生输出，**仅供显示**，不参与判定。

两者并存是刻意设计，修改任一口径需单独授权。
