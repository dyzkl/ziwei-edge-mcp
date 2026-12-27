# 客户端配置矩阵

同一份 `command` / `args` / `env` 结构，换客户端只需换落地位置。

## 配置字段说明

| 字段 | 说明 |
|---|---|
| `command` | 必为 `node` |
| `args[0]` | bundle 的**绝对路径**，按本机实际路径调整 |
| `env.IS_CLOUD` | **必须为 `false`**，否则隐私模式不可用 |
| `env.OLLAMA_BASE_URL` | 本机 Ollama 地址，结尾 `/v1` 会被自动剥离后拼 `/api/chat` |
| `env.OLLAMA_MODEL` | 隐私主候选模型（8GB 显存建议 `qwen2.5:7b`） |
| `env.OLLAMA_MODEL_BACKUP` | 隐私备候选模型（建议 `qwen2.5:3b`） |
| `env.DISABLE_PROVIDERS` | 禁用云端 provider，使 auto 模式也保持纯本地 |

---

## 各客户端落地位置

| 客户端 | 配置文件 | 落地路径 | 实际可用 |
|---|---|---|---|
| AnythingLLM | `anythingllm.mcp.json` | Settings → Agent Skills / MCP | ✅ |
| Claude Desktop | `claude-desktop.mcp.json` | `%APPDATA%\Claude\claude_desktop_config.json` | ✅ |
| Cursor | `cursor.mcp.json` | 项目内 `.cursor/mcp.json` 或 `~/.cursor/mcp.json` | ✅ |
| AiPy | `aipy.mcp.json` | 本机 MCP 配置（设置 → MCP 服务） | ✅ |
| Dify / Coze | `dify-mcp.md` | **走 HTTP/SSE**，启动 `ziwei-mcp-http.bundle.cjs` | ✅ |
| 任意支持 MCP 的客户端 | 无 | `npx -y ziwei-edge-mcp`（npm 包） | ✅ |

---

## 最小验证（配置前先跑这一条）

```powershell
cd C:\Users\dengy\ziwei-doushu
node mcp\demo.mjs
```

看到 `汇总：16/16 项通过` 即说明 bundle 工作正常，再去做客户端配置。

---

## 模型选型建议（按显存）

| 显存 | 建议主模型 | 备模型 | 实测结论 |
|---|---|---|---|
| 8 GB（如 RTX 4070 Laptop） | `qwen2.5:7b`（4.7 GB） | `qwen2.5:3b`（1.9 GB） | ✅ 6/6 PASS，48.7s |
| ≥ 20 GB | `qwen3.8:27b`（17.7 GB） | `Bonsai-27B` | 理论可用；本机未实测 |

> ⚠️ 8 GB 显存下 `qwen3.8:27b` 会 30s 响应头超时，`Bonsai-27B` >90s 超时——示例配置已改为 7B+3B。

---

## 安全提醒

本 Server 以 stdio 方式由客户端拉起，**不需要开放端口**。`IS_CLOUD=false` 时全程本机推理，数据不出本机。

若把 `OLLAMA_BASE_URL` 指向远程地址，隐私承诺即失效——配置前请确认该地址为本机（`localhost` / `127.0.0.1`）。
