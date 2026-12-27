# ziwei-edge-mcp

紫微斗数端侧 MCP Server（独立发行 v0.3.1）。一句话接入 Claude Desktop / Cursor / DeepSeek Harness / MiniMax Code / AiPy Pro / WorkBuddy / Qoder CN / Codex 等支持 MCP 的 Agent。

## 特点

- **六工具全链路**：`cast_chart`（起盘）→ `chart_brief`（速览）/ `detect_patterns`（格局）→ `interpret`（解读），另有 `privacy_report`、`list_providers`。
- **真太阳时与历法边界**：`clockHour` / `clockMinute` + `city` / `longitude` 自动换算真太阳时，含早/晚子时口径与 1986–1991 中国夏令时预警，返回 `timeMeta`。
- **端侧隐私**：`privacy=true` 时全程仅本机 Ollama 推理，**数据不出本机**。
- **防幻觉守门**：输出前校验星曜白名单，编造的星曜会被检出并标注。
- **零依赖单文件**：bundle 仅 ~1.4 MiB，只用 node 内置模块。
- **双传输**：stdio（本地 Agent）+ Streamable HTTP（2025-06-18 / 2025-11-25，兼容旧 SSE）。
- **DSH 原生插件**：`@dyzkl/edge-mcp-dsh`，直接向 DeepSeek Harness 注入 6 个原生工具与 SKILL。

## 安装与接入（stdio）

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

## Streamable HTTP 模式

```bash
MCP_HTTP_PORT=12790 MCP_API_KEY=your-key npx -y ziwei-edge-mcp-http@0.3.1
```

| 路由 | 用途 |
|---|---|
| `GET /health` | 健康检查（含隐私可用性） |
| `POST /mcp` | Streamable HTTP JSON-RPC（`Accept: application/json` 或 `text/event-stream`，支持单条与批量，initialize 下发 `Mcp-Session-Id`） |
| `GET /mcp` | 兼容旧 SSE 客户端的 endpoint 事件 |
| `DELETE /mcp` | 会话终止 |

> 默认仅绑 `127.0.0.1`。对外提供服务请务必设置 `MCP_API_KEY`。

## 环境变量

| 变量 | 说明 |
|---|---|
| `IS_CLOUD` | 必须为 `false` 才能用隐私模式 |
| `OLLAMA_BASE_URL` | 本机 Ollama 地址（结尾 `/v1` 自动剥离后拼 `/api/chat`） |
| `OLLAMA_MODEL` | 隐私主候选模型 |
| `OLLAMA_MODEL_BACKUP` | 隐私备候选模型 |
| `DISABLE_PROVIDERS` | 逗号分隔禁用云端 provider |
| `MCP_HTTP_HOST` / `MCP_HTTP_PORT` | HTTP 监听地址与端口 |
| `MCP_API_KEY` | HTTP 鉴权密钥（建议对外时必设） |
| `MCP_CORS_ORIGIN` | CORS 允许源，默认 `*` |

## 独立发行与许可边界

衍生自 [Renhuai123/ziwei-doushu](https://github.com/Renhuai123/ziwei-doushu)（代码 MIT，数据集 CC BY 4.0）。**本包不包含、不打包、不转授任何上游 `data/` 数据集**；内联依赖 `iztro 2.5.8`、`lunar-javascript` 均为 MIT。完整声明见随包 `LICENSE`、`NOTICE.md` 与 `THIRD_PARTY_LICENSES.md`。

## 免责声明

命理内容属传统文化参考，不构成医疗、投资、法律建议。
