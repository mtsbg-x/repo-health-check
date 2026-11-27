# Git 仓库接入体检

输入一个 GitHub 仓库地址，30 秒内得到一份「能不能顺利接入」的体检报告：**接入就绪度评分 + 五类风险清单 + 可点击定位的证据**。

纯前端静态站，没有后端、不落库、不执行被扫描仓库的任何代码。

<img src="./docs/images/home.png" alt="首页：输入仓库地址并开始体检" width="820">

## 快速开始

```bash
npm install
npm run dev      # http://localhost:5173
```

其他命令：

```bash
npm test          # 84 条单元测试，不依赖网络
npm run build     # 产出 dist/，可直接部署到 Vercel / Netlify / GitHub Pages
npm run preview   # 本地预览构建产物
```

环境要求：Node 20+，Chrome / Edge 最新版。

## 它检查什么

| 维度 | 权重 | 具体规则 |
| --- | --- | --- |
| 文档 | 20 | README 是否存在、是否够用（长度 + 安装/运行关键词）、LICENSE、`.env.example` |
| 依赖 | 25 | 是否有依赖清单、是否有锁文件、是否用通配版本、是否有安装期执行脚本 |
| 脚本 | 20 | 是否存在启动入口、是否只依赖 Windows 脚本、脚本里是否有 Windows 专有命令 |
| 可移植性 | 20 | 盘符路径、`/Users/`、`/home/` 绝对路径、反斜杠拼接、硬编码 localhost/IP、Windows 专用脚本 |
| 安全 | 15 | `sk-`/`AKIA`/`ghp_` 等云端密钥、私钥文件、Bearer Token、`.env` 入库、字面量密码 |

- 每条问题都带 **文件 + 行号 + 脱敏片段 + 修复建议**；
- 报告里的密钥片段会统一脱敏（只保留首尾 4 位），避免二次泄露；
- 文档类文件（`*.md`、`docs/`、`.github/`）不参与路径规则——说明书里的示例路径不是代码缺陷。

评分规则：从满分逐项扣减，单项不会扣成负数；等级为 `≥90 可直接接入 / 75–89 小修可用 / 60–74 需要整改 / <60 高风险`。
**未检查项不扣分，但会在报告里明确标出**——没查到不等于没问题。

<img src="./docs/images/report.png" alt="报告页：评分环、五维得分与风险清单" width="820">

> 截图顶部蓝条是更新追踪在工作：同一 commit 再次扫描会复用上次结果，点「重新扫描」可强制重跑。

## 分享与导出

- 扫描完成后地址栏会变成 `?repo=owner/name&ref=<commit>`，把链接发给别人，打开即复现同一份报告；
- 「导出 Markdown」生成可直接贴进 PR / Issue 的报告，「导出 JSON」给后续自动化用；
- 导出文件与报告页都固定标注 `owner/repo@commit`，同一份结论永久可追溯。

## 更新追踪（设计说明）

当前版本已实现轻量版：

1. 扫描成功后把报告与 commit 存进 `localStorage`（键 `rhc:scan:v2:<owner>/<repo>`，版本号随规则变动递增，升级后旧缓存自动失效）；
2. 再次扫描时先取最新 commit：**没变就直接复用上次结果**，不再抓取 300 个文件；
3. 变了就调一次 `compare` 接口，在报告顶部提示「距上次扫描新增 N 个 commit」，然后重新扫描；
4. 若 compare 失败（force push 等），降级为全量扫描并提示。

生产化（本仓库未实现，写在这里作为设计）：

- **怎么发现更新**：Webhook（push 事件）触发，或定时轮询 + 条件请求（`ETag` / `If-None-Match`，304 不计费）；单机场景用 cron 即可。
- **怎么避免全量重算**：以 commit 为主键缓存报告；用 tree 里每个文件的 blob sha 建指纹，只重抓 sha 变化的文件；评分按维度局部重算。
- **怎么标注 commit**：缓存键、报告页、导出文件三处都写 `owner/repo@sha`，缓存失效也不影响可复现性。
- **失败与限流怎么兜底**：请求队列 + 令牌桶（无 token 1 req/s，有 token 5 req/s）；403 读 `X-RateLimit-Reset` 退避重试；超阈值降级为「仅路径分析」；命中缓存优先，失败不写缓存。

## 网络适配

GitHub 的 `raw.githubusercontent.com` 在部分网络环境不可达。工具会按顺序自动回退：

1. `raw.githubusercontent.com`（不消耗 API 配额，首选）
2. `cdn.jsdelivr.net`（CDN 镜像）
3. GitHub Contents API（需要 Token，逐文件消耗配额）

三个源都失败时，页面会直接报错并列出每个源的具体原因，而不是给出一份虚假的高分报告。页面上的**「网络诊断」**按钮可以快速判断是哪个域名不通。

## 已知限制

- 只支持 GitHub，公开仓库无 Token 时受 60 次/小时配额限制（一次扫描约 3–4 次请求，文件内容走 raw 不占配额）；
- 单次最多分析 300 个文件、2000 条路径，单文件超过 512KB 跳过；
- 规则基于正则与启发式，会有误报（尤其是密钥类），每条都提供证据片段供人工复核；
- 不做依赖漏洞（CVE）扫描、不做代码执行、不做 AST 级分析。

## 技术栈与结构

Vite 6 · React 19 · TypeScript（strict）· Tailwind 4 · Vitest 3。无路由库、无状态库、无图表库。

```
src/core/          纯逻辑：github 客户端、文件抓取、五类规则、评分、缓存、导出
src/pages/         Home（输入与诊断）、Report（报告页）
src/components/    评分环、维度条、风险清单
docs/superpowers/  设计文档与实施计划
examples/          故意含缺陷的样例仓库（用于回归）
```

## AI 使用说明

本项目在 AI 编码工具辅助下完成，哪些是 AI 写的、怎么验证的、AI 错在哪，都记录在 [AI_USAGE.md](./AI_USAGE.md)。
