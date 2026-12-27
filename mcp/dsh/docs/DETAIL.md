# 紫微斗数端侧 MCP · DSH 原生插件

直接在 DeepSeek Harness 内注册 6 个原生工具，无需启动外部 MCP 进程或 HTTP 服务：

| 工具 | 用途 |
|---|---|
| `ziwei_cast_chart` | 排盘；支持 `clockHour` / `clockMinute` + `city` 或 `longitude` 自动校正真太阳时、早/晚子时与 1986–1991 中国夏令时预警，并返回 `timeMeta`；兼容旧 `hour`（0–11）参数 |
| `ziwei_chart_brief` | 约 1KB 命盘速览 |
| `ziwei_detect_patterns` | 格局识别与合成定性 |
| `ziwei_privacy_report` | 端侧隐私环境自检 |
| `ziwei_list_providers` | 列出可用解读模型 |
| `ziwei_interpret` | 防幻觉守门解读，`privacy=true` 仅走本机 Ollama |

同时按 Agent Skills 规范注入内置 `SKILL.md`（含触发词、五步工作流、三条硬约束与免责声明）；可通过 `config.registerSkill: false` 关闭。

## 边界与限制

- 排盘内核基于 `iztro 2.5.8` 与倪海厦《天纪》体系，不宣称权威命理正确性；输出仅供传统文化参考。
- 真太阳时采用经度差 + NOAA/Meeus 均时差近似；1986–1991 夏令时按官方日期窗口回拨 1 小时。
- `ziwei_interpret` 的隐私模式依赖本机已安装并运行 Ollama；未安装时 `privacy_report` 会明确报告不可用。
- 不修改项目的 5 个 SHA-256 保护文件，不改变默认 Web 链路。

## 源码与许可

衍生自 [Renhuai123/ziwei-doushu](https://github.com/Renhuai123/ziwei-doushu)（代码 MIT，数据集 CC BY 4.0）。本插件包仅含构建产物与说明文档。
