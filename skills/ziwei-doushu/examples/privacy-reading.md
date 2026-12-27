# 示例：端侧隐私模式解读

> 场景：用户关心数据安全，要求「不要把我的出生信息传到云端」。

---

## 用户输入

> 「我的生日不想上传到网上，能不能只看我的命盘？」

---

## 步骤 1｜隐私环境自检（先查再承诺）

```json
{ "name": "privacy_report", "arguments": {} }
```

返回示例：

```json
{ "privacyAvailable": true,
  "hasCloudCandidate": true,
  "isCloudEnv": false,
  "disabled": [],
  "localKeys": ["ollama-7b", "ollama-3b"],
  "warnings": [] }
```

**判定**：

| 字段 | 含义 | 处理 |
|---|---|---|
| `privacyAvailable` | 能否安全启用隐私模式 | `false` → 直接告知用户本机不支持，**不要假承诺** |
| `isCloudEnv` | 是否云端部署 | `true` → 隐私模式不可用（本地 Ollama 被剔除） |
| `localKeys` | 本地可用模型 | 空数组 → 需先 `ollama pull` |
| `warnings` | 警告 | 需原样转述给用户 |

---

## 步骤 2｜以隐私模式起盘与解读

```json
{ "name": "cast_chart", "arguments": {
    "year": 1992, "month": 8, "day": 3, "hour": 6, "gender": "male" } }
```

```json
{ "name": "interpret", "arguments": {
    "chart": "<chart>",
    "question": "请分析我的命宫主星与性格特征",
    "privacy": true } }
```

返回的关键字段：

```
meta.provider = "ollama-7b"      ← 必为本地候选
meta.privacy = true
meta.hallucinationGuard = "pass"
```

**隐私模式下 `meta.provider` 一定是本地 key**（`ollama-7b` 或 `ollama-3b`）。若返回的是云端 key（`deepseek` 等），说明隐私校验被绕过——这是异常，应当报错而非继续输出。

---

## 步骤 3｜向用户说明隐私保证（话术）

> 「这次解读走的是你本机的 Ollama 模型（`ollama-7b`），出生信息和命盘**全程不出本机**，云端 provider 已在候选池中被排除，缓存也已跳过。如果后续你换了环境发现 `privacyReport.privacyAvailable` 为 false，我会直接告诉你，而不会假装能保密。」

---

## 常见误区

| ❌ 错误做法 | 原因 |
|---|---|
| 不调 `privacy_report` 就承诺「绝对不上传」 | 环境可能不支持，承诺即撒谎 |
| `privacy=true` 但 `provider` 指定了 `deepseek` | 冲突；隐私模式只走本地候选 |
| 把 `IS_CLOUD=true` 的环境当成本机用 | 隐私请求会被拒绝（503） |
| 隐私模式下去查缓存命中 | 隐私模式会跳过缓存，命中即异常 |

---

## 相关命令

```powershell
# 检查本机 Ollama 是否就绪
ollama list

# 隐私模式主/备模型（环境变量）
$env:IS_CLOUD='false'
$env:OLLAMA_MODEL='qwen2.5:7b'
$env:OLLAMA_MODEL_BACKUP='qwen2.5:3b'

# 离线验证（无真实模型，用桩）
node mcp\mock-ollama.mjs
node mcp\demo.mjs --with-interpret
```
