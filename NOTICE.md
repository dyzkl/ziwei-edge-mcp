# NOTICE · 衍生来源与许可边界

本发行版（`ziwei-edge-mcp` / `@dyzkl/edge-mcp-dsh` / `skills/ziwei-doushu`）为**独立发行**的 MCP + Skill + DSH 插件增量包，衍生自上游开源项目，特此声明来源与许可边界。

## 1. 上游代码（MIT）

- 项目：[Renhuai123/ziwei-doushu](https://github.com/Renhuai123/ziwei-doushu)（官网 <https://ouranic.cn>）
- 上游代码许可：**MIT License**，Copyright (c) 2026 紫微研究
- 本发行版中 `mcp/core.ts`、`mcp/time.ts`、`mcp/dsh-plugin.ts`、`mcp/ziwei-mcp-server.ts`、`mcp/ziwei-mcp-http.ts`、`tests/*.test.ts` 与 `skills/ziwei-doushu/` 均基于上游代码库与文档结构新增/改编；构建时需与上游 `lib/ziwei/*` 一起编译。
- 保留上游 MIT 许可与版权声明：见 `LICENSE` 与 `THIRD_PARTY_LICENSES.md`。

## 2. 上游数据集（CC BY 4.0，未随本发行版分发）

- 上游 `data/` 及 GitHub Releases 发布的命盘数据集（v3.0 / v4.0 / v5.0 / v6.0，含 518,400 张盘与逐盘解读）以 **Creative Commons Attribution 4.0 International (CC BY 4.0)** 授权，要求保留来源标注。
- **本发行版不包含、不打包、不转授任何上游数据集**：npm 包 `files` 白名单仅含 `dist/` 与 `README.md` / `NOTICE.md`；本 GitHub 仓库亦未含 `data/`。
- 如需使用上游数据集，请直接到 [上游 Releases](https://github.com/Renhuai123/ziwei-doushu/releases) 下载并遵守其 `DATASET-LICENSE` 与署名要求。

## 3. 第三方依赖（随 bundle 内联，各自 MIT）

| 依赖 | 版本 | 许可 | 用途 |
|---|---|---|---|
| [iztro](https://github.com/SylarLong/iztro) | 2.5.8（精确锁版） | MIT | 紫微斗数排盘内核 |
| [lunar-javascript](https://github.com/6tail/lunar-javascript) | ^1.7.3 | MIT | 农历/干支换算 |
| [esbuild](https://github.com/evanw/esbuild) | ^0.15.18（仅构建期） | MIT | 打包工具，不进入运行时产物 |

完整声明见 `THIRD_PARTY_LICENSES.md`。

## 4. 内容与商标边界

- 排盘与解读口径遵循倪海厦《天纪》体系；上游所引古籍原文（《紫微斗数全书》《骨髓赋》等）属公有领域，课堂笔记与解读文本的权利归上游项目与相应权利人所有。
- "Ouranic™"、"紫微研究" 等商标与品牌归其各自权利人；本独立发行版仅作技术来源标注，不主张任何商标授权。
- 命理内容属传统文化参考，不构成医疗、投资、法律建议；本软件按 MIT 原样提供，不附带任何命理准确性担保。

## 5. 本发行版自身许可

本发行版新增代码与文档以 **MIT License** 发布（见 `LICENSE`），前提是同时保留上述上游与第三方署名与许可声明。
