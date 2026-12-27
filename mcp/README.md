---
AIGC:
    Label: "1"
    ContentProducer: 001191440300708461136T1XGW3
    ProduceID: 8a217bd1b3c145af3d3e2dc313a2f720_7b93e8dbfafe11f1aa13525400ffa3eb
    ReservedCode1: SRKa5GrRJCWsr21yRldNu7v+Bz7ejWCfnXjGoVhtdOqgkaIIf5RmfonW0wtksZ3P4F+Mg6pda7icLlROLcQHMURuwoqgDD6lOS2SEiBMOTMsW7kZ2gHzU6LgZDLWtnINJoMA1Rop5e3gjg9HqefuKXasp3x4bg8UCXhsAnVk0ymIEDX8KQtIuTBeGx4=
    ContentPropagator: 001191440300708461136T1XGW3
    PropagateID: 8a217bd1b3c145af3d3e2dc313a2f720_7b93e8dbfafe11f1aa13525400ffa3eb
    ReservedCode2: SRKa5GrRJCWsr21yRldNu7v+Bz7ejWCfnXjGoVhtdOqgkaIIf5RmfonW0wtksZ3P4F+Mg6pda7icLlROLcQHMURuwoqgDD6lOS2SEiBMOTMsW7kZ2gHzU6LgZDLWtnINJoMA1Rop5e3gjg9HqefuKXasp3x4bg8UCXhsAnVk0ymIEDX8KQtIuTBeGx4=
---

# 端侧命理 MCP Server — 接入指南

把紫微斗数的多 Provider / Ollama 隐私模式 / 防幻觉约束封装为可在本地独立运行的 MCP Server。零 Next.js / 零 app 依赖，可直接接入 AnythingLLM、llama-server、Ollama 等本地 Agent 后端。

## 1. 架构

```
app/api/* (Next.js Route) ─┐
                            ├──> lib/ziwei/kernel/*  (纯函数内核, 零 Next 依赖) ─┐
lib/ziwei/providers.ts ─────┘                                                   │
                                                                                ├──> mcp/core.ts  (工具 + prompts + resources + dispatch)
                                                                                │        │
                                                        ┌───────────────────────┴────────┴───────────────────────┐
                                                        │                                                        │
                                          mcp/ziwei-mcp-server.ts                            mcp/ziwei-mcp-http.ts
                                          （stdio 薄壳）                                        （HTTP/SSE 薄壳）
                                                        │                                                        │
                                          ziwei-mcp-server.bundle.cjs                            ziwei-mcp-http.bundle.cjs
```

- **核心层 `mcp/core.ts`**：承载全部协议无关业务逻辑——六个工具、三套提示模板、三份资源、JSON-RPC 分发。stdio 与 HTTP 两个入口都复用它，避免逻辑漂移。
- **两个薄壳入口**：`ziwei-mcp-server.ts`（逐行读 stdin / 写 stdout）与 `ziwei-mcp-http.ts`（HTTP 路由 + SSE），只负责传输，不含业务逻辑。
- 内核层 `lib/ziwei/kernel/`：`routing`（候选路由）、`hallucination`（防幻觉守门）、`messages`（消息构建）、`privacy`（隐私校验）。全部为纯函数，仅依赖 `lib/ziwei` 下已有模块。
- 保护文件 `providers.ts` 与 `app/api/*` 解读逻辑**未改动**，仅被复用。默认排盘链路不受影响。
- MCP 协议 `2024-11-05`，实现 `initialize` / `ping` / `tools/*` / `prompts/*` / `resources/*`。

## 2. 构建与运行

```powershell
cd C:\Users\dengy\ziwei-doushu
npm run mcp:build                        # 双产物构建（stdio + HTTP/SSE），并同步到 mcp/pkg/dist/
node mcp\ziwei-mcp-server.bundle.cjs     # 以 stdio MCP Server 运行（通常由 Agent 后端拉起，无需手动执行）
node mcp\ziwei-mcp-http.bundle.cjs       # 以 HTTP/SSE 模式运行（云端 Agent 平台接入）
```

产物清单（均带 `#!/usr/bin/env node`，可直接执行或作为 npm `bin` 入口）：

| 产物 | 体积 | 用途 |
|---|---:|---|
| `ziwei-mcp-server.bundle.cjs` | ~1.42 MiB | stdio，本地 Agent |
| `ziwei-mcp-http.bundle.cjs` | ~1.43 MiB | HTTP/SSE，云端平台 |
| `pkg/dist/*` | 同上 | npm 发布用副本 |

> `esbuild` 已列入 `devDependencies`，`npm ci` 后即可构建。两个 bundle 共享 `mcp/core.ts`，零业务代码重复。

## 3. 工具（六工具，按工作流顺序）

| 工具 | 说明 |
| --- | --- |
| `cast_chart` | **起盘**。入参：`year` / `month` / `day` / `hour`（时辰地支索引 0-11）/ `gender`（male 或 female），可选 `name`、`longitude`。返回完整 `ZiweiChart`。非法公历日期（如 2/30）、越界时辰（>11）与非法性别会被拒绝。**这是全流程的前置步骤。** |
| `chart_brief` | **命盘速览**。入参 `chart`。返回命宫主星 / 五行局 / 当前大限 / 本命四化 / 十二宫主星分布，约 1KB，适合解读前省 token。 |
| `detect_patterns` | **格局识别**。入参 `chart`，可选 `withSynthesis`（默认 true）。返回格局名 / 等级 / 描述 / 涉及宫位 / 成立条件 + 合成定性。 |
| `interpret` | 命盘解读。入参：`chart`（必填）、`question`（必填）、`privacy`（默认 false）、`provider`（默认 auto）、`year`。`privacy=true` 强制仅本地 Ollama、跳过缓存，输出前做防幻觉守门。 |
| `privacy_report` | 检查隐私运行环境：候选池是否含云端、本地 Ollama 是否可用、隐私模式是否可安全启用。无入参。 |
| `list_providers` | 列出当前可用 Provider（key / 名称 / 模型 / 是否本地）。无入参。 |

**推荐调用顺序**：`cast_chart` → `chart_brief` / `detect_patterns` → `interpret`。

`interpret` 返回 `{ text, content:[{type:'text',text}], meta }`，其中 `meta` 含 `provider` / `privacy` / `targetYear` / `hallucinatedStars` / `hallucinationGuard`（`pass` 或 `warn`）。

### 3.1 提示模板（prompts，三套）

| 模板 | 用途 | 参数 |
|---|---|---|
| `ziwei_reading` | 完整解读工作流：起盘 → 速览 → 格局 → 解读 → 输出 | `birth`（必填）、`question`（可选） |
| `liunian_forecast` | 流年运势专项，强制分层表述 | `year`（必填）、`question`（可选） |
| `pattern_analysis` | 格局专项：成立条件、破格风险、古籍出处 | `chart_source`（必填） |

`prompts/get` 返回的正文已内置五步工作流、三条硬约束（防幻觉 / 四化分层 / 隐私承诺）与免责声明，客户端拿到即可直接驱动 Agent。

### 3.2 资源（resources，三份）

| URI | 内容 |
|---|---|
| `ziwei://docs/chart-schema` | ZiweiChart 全字段含义、空宫借对宫规则、三档/七档亮度口径 |
| `ziwei://docs/liunian-rules` | 本命/大限/流年四化层级定义、违规与合规写法对照 |
| `ziwei://docs/workflow` | 五步工作流与六工具编排顺序 |

资源为 `text/markdown`，客户端可随时 `resources/read` 拉取，无需外置文档。

## 4. 接入本地 Agent 后端

### 4.1 Ollama（隐私模式主通道）

- 隐私候选固定为 `ollama-7b` / `ollama-3b`，分别映射到 `OLLAMA_MODEL` 与 `OLLAMA_MODEL_BACKUP`，两路均走 **Ollama 原生 `/api/chat`**（非 `/v1`）。
- `OLLAMA_BASE_URL` 结尾的 `/v1` 会被自动剥离后拼 `/api/chat`；qwen3 系 reasoning 模型经 `/v1` 兼容层会吞掉 content，必须用原生端点 + `think:false` + `keep_alive:24h`。
- 隐私模式主模型 `qwen3.8:27b`，备模型 `Bonsai-27B`；请先在 Ollama 中 `ollama pull` 对应模型。
- 环境变量样例见 `config/ollama.env.example`。

### 4.2 llama-server（OpenAI 兼容 `/v1`）

- llama-server 的 OpenAI 兼容端点通过 `DEEPSEEK_*` / `ZHIPU_*` 映射，在 `auto` / `provider='deepseek'|'zhipu-glm-4'` 模式使用（如 `DEEPSEEK_BASE_URL=http://127.0.0.1:8080/v1`、`DEEPSEEK_MODEL=qwen3.8:27b`）。
- 该 `/v1` 通道**不进入 privacy 候选池**：`privacy=true` 只走 Ollama 原生 `/api/chat`。若需让 llama-server 支持隐私模式，需在其前面挂一层 Ollama `/api/chat` 兼容代理，并把 `OLLAMA_BASE_URL` 指向该代理。
- 环境变量样例见 `config/llama-server.env.example`。

### 4.3 AnythingLLM（MCP stdio 配置）

在 AnythingLLM 的 MCP 配置中加入如下条目（`Settings → Agent Skills / MCP`），由后端以 stdio 拉起本 Server：

```json
{
  "mcpServers": {
    "ziwei-edge": {
      "command": "node",
      "args": ["C:\\Users\\dengy\\ziwei-doushu\\mcp\\ziwei-mcp-server.bundle.cjs"],
      "env": {
        "IS_CLOUD": "false",
        "OLLAMA_BASE_URL": "http://localhost:11434/v1",
        "OLLAMA_MODEL": "qwen3.8:27b",
        "OLLAMA_MODEL_BACKUP": "Bonsai-27B",
        "DISABLE_PROVIDERS": "deepseek,zhipu-glm-4,ark-huoshan"
      }
    }
  }
}
```

样例文件：`config/anythingllm.mcp.json`（按实际安装路径调整 `args[0]`）。

### 4.4 客户端配置矩阵（五家）

同一份 `command` / `args` / `env` 结构，换客户端只需换落地位置。详见 `config/README.md`。

| 客户端 | 样例文件 | 落地路径 |
| --- | --- | --- |
| AnythingLLM | `config/anythingllm.mcp.json` | Settings → Agent Skills / MCP |
| Claude Desktop | `config/claude-desktop.mcp.json` | `%APPDATA%\Claude\claude_desktop_config.json` |
| Cursor | `config/cursor.mcp.json` | 项目内 `.cursor/mcp.json` 或 `~/.cursor/mcp.json` |
| AiPy | `config/aipy.mcp.json` | 设置 → MCP 服务 |
| Dify / Coze | — | **已支持**，走 HTTP/SSE，见 4.5 |

### 4.5 HTTP/SSE 模式（云端 Agent 平台）

Dify、Coze 等不支持本地 stdio 的平台，用 HTTP 入口：

```powershell
$env:MCP_HTTP_HOST='127.0.0.1'   # 默认值，仅本机
$env:MCP_HTTP_PORT='12790'
$env:MCP_API_KEY='your-key'      # 对外提供服务时必设
node mcp\ziwei-mcp-http.bundle.cjs
```

| 路由 | 方法 | 用途 |
|---|---|---|
| `/health` | GET | 健康检查，返回服务信息与 `privacy` 环境报告 |
| `/mcp` | POST | JSON-RPC，支持单条与批量数组 |
| `/mcp` | GET | SSE 事件流（返回 endpoint 后保持 30 秒） |

在 Dify「工具 → 自定义工具」中填入 `http://<host>:<port>/mcp` 并配置 API Key 即可。

> ⚠️ 云托管部署时 `IS_CLOUD=true` 会让 `privacy=true` 失效（返回 503）——「数据不出本机」只在本机部署成立，云端版应定位为「试算版」，与本地「隐私版」明确区分。

### 4.6 npx 一键接入（npm 包）

`mcp/pkg/` 是独立的 npm 包目录（`ziwei-edge-mcp@0.2.0`），发布后用户无需克隆仓库：

```json
{ "mcpServers": { "ziwei-edge": {
    "command": "npx", "args": ["-y", "ziwei-edge-mcp"],
    "env": { "IS_CLOUD": "false", "OLLAMA_BASE_URL": "http://localhost:11434/v1" }
} } }
```

| 项 | 实测值 |
|---|---|
| 包名 / 版本 | `ziwei-edge-mcp` / `0.2.0` |
| tarball 文件数 | 4 个（2 个 bundle + package.json + README） |
| 压缩体积 | 622 kB（解压 3.0 MB） |
| 是否含 data/ | **否**（`files` 白名单只放 dist 与 README） |
| 安装后可调用 | ✅ 实测 `npx ziwei-edge-mcp` 返回正确 initialize 响应 |

发布前本地验证：`cd mcp\pkg && npm pack --dry-run`。

## 5. 隐私模式与关键环境变量

| 变量 | 作用 |
| --- | --- |
| `IS_CLOUD=false` | **隐私模式必需**。为 `true` 时 Ollama 从候选池剔除，`privacy=true` 拒绝并返回 503。 |
| `OLLAMA_BASE_URL` | Ollama 原生端点；结尾 `/v1` 自动剥离后拼 `/api/chat`。 |
| `OLLAMA_MODEL` | 隐私主候选模型（默认建议 `qwen3.8:27b`）。 |
| `OLLAMA_MODEL_BACKUP` | 隐私备候选模型（默认建议 `Bonsai-27B`）。 |
| `DISABLE_PROVIDERS` | 逗号分隔禁用云端 provider（如 `deepseek,zhipu-glm-4,ark-huoshan`），使 auto 模式也保持纯本地。 |

隐私语义：`privacy=true` 时强制仅 Ollama 本地候选、断言候选池不含云端、跳过任何缓存、输出前经 `detectHallucinatedStars` 防幻觉守门；全程数据不出本机。

## 6. 最小可运行演示脚本

```powershell
npm run mcp:demo                    # 握手 + cast_chart 真实起盘 + privacy_report + list_providers + 3 项输入闸门（无需本地模型）
node mcp\demo.mjs --with-interpret  # 追加 interpret 隐私模式解读（需本地 Ollama 或离线桩已提供模型）
```

脚本以子进程拉起 bundle，逐条发送 JSON-RPC 并打印 PASS/FAIL 与退出码；全部通过返回 0。

当前覆盖 26 项断言：协议握手与工具枚举、三套提示模板（含工作流与硬约束校验）、三份资源（含三层层级校验）、起盘与结构合理性、速览与格局识别、隐私与模型枚举，以及 5 项负向用例（未知模板、未知资源、非法日期 2/30、越界时辰 12、非法性别）。

`cast_chart` 已取代早期手工构造的假命盘，演示路径全程走真实排盘。

## 7. 离线可用性验证（无需真实模型 / 不联网）

`mcp/mock-ollama.mjs` 是本地 Ollama `/api/chat` 桩服务（不加载真实模型、不联网），用于在无 Ollama 的环境验证 interpret 纯本地链路与防幻觉守门：

```powershell
# 终端 A：启动桩（默认 127.0.0.1:18341）
node mcp\mock-ollama.mjs

# 终端 B：把 OLLAMA_BASE_URL 指向桩，跑完整验证
$env:OLLAMA_BASE_URL='http://127.0.0.1:18341'; $env:IS_CLOUD='false'
node mcp\demo.mjs --with-interpret
```

预期：全部断言 PASS（无模型模式下 26/26；加 `--with-interpret` 后 27/27）；桩日志显示 `/api/chat model=... think=false keep_alive=24h stream=true`；interpret 的 `meta.privacy=true`、`hallucinationGuard=pass`。

## 8. 配置样例索引

| 文件 | 用途 |
| --- | --- |
| `config/README.md` | **客户端配置矩阵总入口**（含字段说明与显存选型建议） |
| `config/anythingllm.mcp.json` | AnythingLLM / 通用 MCP stdio 接入配置 |
| `config/claude-desktop.mcp.json` | Claude Desktop 配置 |
| `config/cursor.mcp.json` | Cursor 配置 |
| `config/aipy.mcp.json` | AiPy 配置 |
| `config/dify-mcp.md` | Dify / Coze 接入说明（现走 HTTP/SSE） |
| `config/ollama.env.example` | Ollama 本地模型环境变量 |
| `config/llama-server.env.example` | llama-server OpenAI 兼容 `/v1` 环境变量 |
| `demo.mjs` | 最小可运行演示脚本（26 项断言） |
| `mock-ollama.mjs` | 离线验证桩（无需真实模型） |
| `core.ts` | **核心层**：工具 + prompts + resources + dispatch |
| `ziwei-mcp-http.ts` | HTTP/SSE 入口源码 |
| `pkg/package.json` | npm 包定义（`ziwei-edge-mcp@0.2.0`，含 bin 入口） |
| `pkg/README.md` | npm 包首页（安装、双模式、环境变量） |
| `pkg/dist/` | npm 发布产物（构建时自动同步） |

## 9. 配套技能包（Skill）

`skills/ziwei-doushu/` 提供 SKILL.md 技能说明，告诉 Agent 何时唤醒、按什么顺序编排这六个工具。

```
skills/ziwei-doushu/
├── SKILL.md                      # 触发条件 + 5 步工作流 + 3 条硬约束 + 免责声明
├── references/
│   ├── tool-reference.md         # 六工具完整入参/出参
│   ├── chart-schema.md           # ZiweiChart 结构说明
│   └── liunian-rules.md          # 四化分层判定规则
└── examples/
    ├── basic-reading.md          # 例：1990 女命问 2026 运势
    └── privacy-reading.md        # 例：端侧隐私模式解读
```

**MCP 解决「能做什么」，Skill 解决「怎么用、什么时候用」——两者配套使用效果最佳。**

*（内容由AI生成，仅供参考）*
