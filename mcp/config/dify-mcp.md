# Dify / Coze 接入说明

Dify 与 Coze 不支持本地 stdio MCP，**现已支持**通过 HTTP/SSE 入口接入。

## 启动 HTTP 入口

```powershell
cd C:\Users\dengy\ziwei-doushu
$env:MCP_HTTP_HOST='127.0.0.1'   # 默认；跨机访问需改 0.0.0.0 并务必设密钥
$env:MCP_HTTP_PORT='12790'
$env:MCP_API_KEY='your-key'      # 对外提供服务时必设
node mcp\ziwei-mcp-http.bundle.cjs
```

启动后 stderr 会打印监听地址与鉴权状态（不污染 stdout 协议流）。

## 路由

| 路由 | 方法 | 用途 |
|---|---|---|
| `/health` | GET | 健康检查（含服务信息与 privacy 环境报告），可配 Dify 的健康探针 |
| `/mcp` | POST | JSON-RPC，支持单条与批量数组 |
| `/mcp` | GET | SSE 事件流（返回 endpoint 后保持 30 秒） |

## Dify 配置步骤

1. 在 Dify「工具 → 自定义工具 → 创建自定义工具」中，服务器地址填 `http://<host>:<port>/mcp`
2. 鉴权方式选 `API Key`，Header 名填 `Authorization`，值填 `Bearer <your-key>`
   （或 Header 名 `x-api-key`，值直接填密钥）
3. 保存后 Dify 会自动拉取 `tools/list`，应看到 6 个工具
4. 若拉取失败，先用浏览器或 curl 访问 `http://<host>:<port>/health` 确认服务可达

```powershell
# 快速自检（启动服务后另开终端）
curl http://127.0.0.1:12790/health
```

## 隐私提醒

- `privacy=true` 仍要求**推理在本机 Ollama**，HTTP 只是传输层，不影响「数据不出本机」语义。
- 但若把服务部署到云端（`IS_CLOUD=true`），`privacy=true` 会被拒绝（503）——此时隐私承诺不成立，云端版应定位为「试算版」。
- 跨机暴露时必须设置 `MCP_API_KEY`，否则任何能访问该端口的人都能调用。
