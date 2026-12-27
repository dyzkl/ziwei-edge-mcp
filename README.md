# ziwei-edge-mcp · 紫微斗数端侧 MCP + Skill + DSH 插件（独立发行 v0.3.1）

端侧紫微斗数 MCP Server，附带 Agent Skill 与 DeepSeek Harness 原生插件。本仓库为**独立发行**的增量包，衍生自 [Renhuai123/ziwei-doushu](https://github.com/Renhuai123/ziwei-doushu)（上游代码 MIT，数据集 CC BY 4.0）。详见 [NOTICE.md](./NOTICE.md) 与 [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md)。

## 一键接入（MCP）

支持 stdio 与 Streamable HTTP，协议协商 `2025-11-25 / 2025-06-18 / 2025-03-26 / 2024-11-05`。

```json
{
  "mcpServers": {
    "ziwei-edge": {
      "command": "npx",
      "args": ["-y", "ziwei-edge-mcp@0.3.1"],
      "env": {
        "IS_CLOUD": "false",
        "OLLAMA_BASE_URL": "http://localhost:11434/v1",
        "OLLAMA_MODEL": "qwen2.5:7b",
        "OLLAMA_MODEL_BACKUP": "qwen2.5:3b"
      }
    }
  }
}
```

- npm：<https://www.npmjs.com/package/ziwei-edge-mcp>
- 官方 MCP Registry：`io.github.dyzkl/ziwei-edge-mcp`
- 客户端配置矩阵：`mcp/config/`（Claude Desktop / Cursor / AnythingLLM / AiPy / Dify 说明）

## 安装 Agent Skill

```bash
npx -y skills add dyzkl/ziwei-edge-mcp
```

根目录 `SKILL.md` 与 `skills/ziwei-doushu/` 均符合 Agent Skills 规范，包含触发词、5 步工作流、3 条硬约束（防幻觉 / 四化分层 / 端侧隐私承诺）与免责声明。

## DeepSeek Harness (DSH) 原生插件

```bash
dsh plugin --profile web add "@dyzkl/edge-mcp-dsh"
```

零子进程、零端口，直接向 `ctx.tools` 注入 6 个原生工具并注册 Skill；见 `mcp/dsh/`。

## 能力

| 工具 | 用途 |
|---|---|
| `cast_chart` | 排盘；支持 `clockHour` + `city`/`longitude` 自动换算真太阳时（经度差 + NOAA/Meeus 均时差）、早/晚子时口径、1986–1991 中国夏令时预警，返回 `timeMeta`；兼容旧 `hour` 参数 |
| `chart_brief` | 约 1KB 命盘速览 |
| `detect_patterns` | 格局识别与合成定性 |
| `privacy_report` | 端侧隐私环境自检 |
| `list_providers` | 列出可用模型 |
| `interpret` | 防幻觉守门解读，`privacy=true` 仅走本机 Ollama |

另有 3 套 prompts 与 3 份 resources。

## 独立发行与许可边界

| 组成 | 来源 | 许可 | 是否随本发行版分发 |
|---|---|---|---|
| 本增量 MCP/Skill/DSH 源码与文档 | dyzkl（衍生自上游） | MIT | ✅ |
| 上游排盘引擎与 Web 应用代码 | [Renhuai123/ziwei-doushu](https://github.com/Renhuai123/ziwei-doushu) | MIT（Copyright © 2026 紫微研究） | 仅源码引用，构建时需与上游 `lib/ziwei/*` 配合 |
| 上游 `data/` 与 Releases 命盘数据集（v3.0–v6.0） | 同上 | **CC BY 4.0**（须署名） | ❌ **不包含、不打包、不转授** |
| `iztro 2.5.8`、`lunar-javascript ^1.7.3` | SylarLong / 6tail | MIT（内联进 bundle） | ✅ 保留各自版权声明 |
| 古籍原文（《紫微斗数全书》《骨髓赋》等） | 公有领域 | Public Domain | 口径引用 |
| 《天纪》课堂笔记与解读文本 | 上游项目及相应权利人 | 见上游声明 | 不随本发行版分发 |
| Ouranic™ / 紫微研究 等商标 | 各自权利人 | 未授权 | 仅作技术来源标注 |

- **不主张上游数据集权利**：需要命盘数据请直接访问[上游 Releases](https://github.com/Renhuai123/ziwei-doushu/releases)并遵守其 `DATASET-LICENSE` 与署名要求。
- **不宣称权威命理正确性**：排盘基于 `iztro 2.5.8`，解读依据倪海厦《天纪》体系；命理内容属传统文化参考，不构成医疗、投资、法律建议。
- **软件按 MIT 原样提供**：无明示或默示担保，详见 `LICENSE`、`NOTICE.md` 与 `THIRD_PARTY_LICENSES.md`。

## 本仓库与上游源码的关系

`mcp/core.ts`、`mcp/time.ts`、`mcp/dsh-plugin.ts` 为增量源码，构建时需放在上游 `ziwei-doushu` 检出目录中（依赖 `lib/ziwei/*`）。普通使用者无需构建，直接用已发布的 npm 包或 DSH 插件即可。
