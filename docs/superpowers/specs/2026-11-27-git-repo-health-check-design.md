# Git 仓库接入体检 · 设计文档（SPEC）

- 日期：2026-11-27
- 状态：待评审
- 交付形态：纯前端静态站（Vite + React + TS + Tailwind），一次 `npm i && npm run dev` 可跑

## 1. 背景与目标

新人把一个开源仓库接入到自己的工作流之前，需要先判断：**这个仓库能不能跑起来、会不会踩坑、有没有泄密风险。** 人工翻一遍 README、依赖、脚本、路径和密钥，十几分钟起步，且容易漏。

本项目是一个 Web 工具：输入 GitHub 仓库链接，自动给出一份「接入就绪度」报告——评分、五类风险清单、可点击定位的文件证据——让接入者 30 秒内知道该从哪查起。

**成功标准**：一个没看过该仓库的人，打开报告后能回答三个问题：
1. 我能直接跑起来吗？
2. 最大的三个坑是什么？
3. 每个坑在哪个文件哪一行？

## 2. 用户与场景

| 角色 | 场景 | 关注点 |
|---|---|---|
| 接入工程师（主） | 评估一个待接入仓库 | 能不能跑、依赖是否可复现 |
| 安全/合规（次） | 快速判断仓库是否含密钥 | 高危项、`.env` 是否入库 |
| 仓库作者（次） | 自检自己的项目 | 我的 README 和脚本够不够完整 |

## 3. 范围

**做**：GitHub 公开仓库（可选 token 支持私有 + 提额）、五类静态规则分析、量化评分、可视化报告、分享链接、导出 Markdown/JSON、本地记录上次扫描的 commit。

**不做**（YAGNI，明确排除）：
- 不做 AI 评分/建议（加分项放弃，规则引擎重在可验证）
- 不做 GitLab / Gitee / 自建 Git 服务
- 不做代码安全审计（SAST）、依赖漏洞库比对（CVE）
- 不做服务端、不做账号体系、不落库
- 不克隆/执行仓库代码（只读文件内容，绝不 `npm install` 别人的仓库）

> 安全边界：工具只做文本读取与正则匹配，不执行被扫描仓库的任何代码。

## 4. 核心流程

```
输入 URL (github.com/owner/repo)
  → 解析校验
  → GET /repos/{o}/{r}                     默认分支、体积、license、archived
  → GET /git/trees/{branch}?recursive=1     全量路径 + blob sha（1 次请求）
  → 按规则挑选需读内容的文件（上限 300 个）
  → 抓内容：raw.githubusercontent.com → cdn.jsdelivr.net → Contents API 依次回退
  → 规则引擎 → Finding[]
  → 评分 → Report
  → 渲染 + 写入 localStorage（commit sha 指纹）
```

## 5. 功能需求与验收

| ID | 需求 | 验收 |
|---|---|---|
| F1 | 输入仓库 URL，支持 `https://github.com/o/r`、`github.com/o/r`、`o/r`、带 `.git` 后缀、带子路径 | 五种输入解析出同一个 owner/repo；非法输入给出明确提示 |
| F2 | 可选填 GitHub Token，存 `sessionStorage`（关标签页即清），不写 localStorage、不上传 | 刷新后仍生效；关闭标签页后需要重填；网络面板可确认没有发往第三方 |
| F3 | 扫描进度可见：当前阶段 + 已读文件数/总数 | 300 文件仓库扫描过程中进度单调递增，无卡死 |
| F4 | 报告页展示：总分、等级、五维度分数、风险清单、文件树 | 每个维度扣分项可展开；每条风险可点开证据片段 |
| F5 | 风险清单支持按严重级/类别筛选，按 severity 排序 | 筛选后计数正确，blocker 恒在最前 |
| F6 | 分享链接 `?repo=owner/name&ref=<sha>`：打开即重新扫描并定位到该 commit | 新标签页打开同一链接得到同一 commit 的报告；ref 无法解析时降级到默认分支并提示 |
| F7 | 导出 Markdown / JSON | 导出内容含仓库、commit、分数、全部 finding；Markdown 可直接贴进 README |
| F8 | 更新追踪：记录上次扫描的 commit，再次扫描时显示差异 | 同一仓库第二次扫描显示“距上次扫描新增 N 个 commit”；commit 未变时提示“内容未变，直接复用上次结果”，且不再发起内容抓取 |

## 6. 规则清单

每条规则输出一个 `Finding`：`{id, category, severity, dimension, penalty, title, file?, line?, snippet?, fix}`。
`severity` 三档：`blocker` / `warn` / `info`；`info` 默认不扣分（penalty=0），例外只有 PATH-03 与 SCR-01，二者在归属维度上的扣分见第 7 节。
**每条规则只归属一个维度**，不会同时影响两个维度（SCR-01 归“可移植性”，不归“脚本”）。

### 6.1 文档与启动完整性（DOC）

| ID | 判定 | 严重级 |
|---|---|---|
| DOC-01 | 仓库根目录（或 `docs/`）无 README | blocker |
| DOC-02 | README 少于 500 字符扣 6；或缺少“安装/install/setup”与“运行/run/start/usage”关键词扣 3 | warn |
| DOC-03 | 无 LICENSE 文件 | warn |
| DOC-04 | 代码中出现 `process.env`/`os.environ` 等环境变量引用，但无 `.env.example`/`.env.sample` | warn |

### 6.2 依赖可复现性（DEP）

| ID | 判定 | 严重级 |
|---|---|---|
| DEP-01 | 无任何依赖清单（`package.json` / `requirements.txt` / `pyproject.toml` / `go.mod` / `Cargo.toml` / `Gemfile`） | blocker |
| DEP-02 | 有清单但无锁文件（`package-lock.json` / `pnpm-lock.yaml` / `yarn.lock` / `poetry.lock` / `go.sum` / `Cargo.lock`） | warn |
| DEP-03 | 依赖版本为 `*` / `latest` / `>=0` 等不可复现范围 | warn |
| DEP-04 | 存在 `preinstall` / `postinstall` / `prepare` 等安装期执行脚本 | warn |

### 6.3 Windows 专用脚本（SCR）

| ID | 判定 | 严重级 |
|---|---|---|
| SCR-01 | 存在 `.bat` / `.cmd` / `.ps1` / `.vbs` 文件 | info（仅在“跨平台接入”维度扣分） |
| SCR-02 | 启动方式只提供 Windows 脚本（无 `package.json` scripts 或跨平台入口） | warn |
| SCR-03 | 启动脚本含 Windows 专有命令（`copy`、`del`、`type`、`%~dp0`、`set /p`、`$env:` 之外的 cmd 内建） | warn |

### 6.4 硬编码路径（PATH）

| ID | 判定 | 严重级 |
|---|---|---|
| PATH-01 | 出现盘符绝对路径 `[A-Za-z]:\\` 或 `[A-Za-z]:/` | warn |
| PATH-02 | 出现 `/Users/<name>/`、`/home/<name>/`、`/root/` 等本机绝对路径 | warn |
| PATH-03 | 用反斜杠拼接路径（`\\` 硬编码分隔符） | info |
| PATH-04 | 硬编码 `localhost:端口` 或固定 IP 作为服务地址 | info |

排除：`node_modules/`、`dist/`、`build/`、`.git/`、lock 文件、图片等二进制、`fixtures/` 测试样例目录。
另外，**文档类文件（`*.md`/`*.mdx`/`*.txt`、`docs/`、`.github/`）不参与路径规则**：说明文字里的示例路径（如报错信息中的 `C:\foo\bar`）不是代码缺陷，算进来只会制造噪声。

### 6.5 密钥与敏感信息（SEC）

| ID | 判定 | 严重级 |
|---|---|---|
| SEC-01 | 匹配 `sk-[A-Za-z0-9]{20,}`、`AKIA[0-9A-Z]{16}`、`AKID[A-Za-z0-9]{16,}`、`ghp_[A-Za-z0-9]{36}`、`github_pat_[A-Za-z0-9_]{22,}` | blocker |
| SEC-02 | 出现 `-----BEGIN ... PRIVATE KEY-----` | blocker |
| SEC-03 | 出现 `Bearer <长串>` 或 `Authorization:\s*\S{20,}` 且非占位符 | warn |
| SEC-04 | 仓库提交了 `.env` / `.env.production` 等真实环境文件（非 `.example`） | blocker |
| SEC-05 | 字面量 `password=...` / `secret=...` / `token=...` 且值非占位符 | warn |
| SEC-06 | 命中 SEC-01~05 但值形如 `xxx`、`your-key`、`<token>`、`***`、`changeme` | info（疑似占位，仅提示） |

误报控制：单个文件命中超过 20 处时只保留前 5 条并注明“该文件命中 N 处”；命中位于注释中的降一级。

## 7. 评分模型

总分 100，从满分扣减，**每个维度的扣分上限等于该维度满分**（不会扣成负数）。

| 维度 | 满分 | 扣分规则（示例，全部在上表 penalty 中定义） |
|---|---|---|
| 文档 | 20 | DOC-01 −12；DOC-02 −6；DOC-03 −4；DOC-04 −2 |
| 依赖 | 25 | DEP-01 −10；DEP-02 −8；DEP-03 −4（最多 −8）；DEP-04 −3（最多 −6） |
| 脚本 | 20 | SCR-02 −10；SCR-03 −5（每处，最多 −15）。SCR-01 不在本维度计分 |
| 可移植性 | 20 | PATH-01/02 每处 −3（最多 −14）；SCR-01 每类 −2（最多 −6）；PATH-03 每处 −1（最多 −3） |
| 安全 | 15 | SEC-01 −15（每处，封顶 15）；SEC-02 −12；SEC-04 −10；SEC-03/05 −4（最多 −8） |

等级：`≥90 可直接接入` / `75–89 小修可用` / `60–74 需要整改` / `<60 高风险`。

**未检查 ≠ 满分**：因抓取失败或超限而没扫到的项**不扣分**（按满分计），但必须如实暴露——报告顶部标注“N 项未检查”，维度卡片显示 `已检查 M/N`，总分旁标注“含未检查项”。避免“没查到就当没问题”的假阳性。

## 8. 非功能需求

- **配额**：无 token 时首次扫描消耗 3 次 API（repo + tree + head commit），重复扫描 4 次（多一次 compare），其余走 raw；报告页显示剩余配额。
- **规模上限**：文件数 > 2000 只分析前 2000 个路径；单文件 > 512KB 跳过并标记 info；需读内容的文件上限 300 个，超出按优先级截断并提示。
- **耗时**：300 个文件、并发 6，目标 ≤ 20s（家用宽带）。
- **浏览器**：Chrome / Edge 最新两个大版本；不做 IE、不做移动端优化（响应式可读即可）。
- **界面语言**：中文。所有错误文案必须说明“为什么”和“怎么办”。
- **无障碍**：语义标签、键盘可达、颜色对比度 ≥ 4.5:1，严重级不只靠颜色区分。

## 9. 技术架构

**依赖**（显式批准，见 AGENTS.md）：`react`、`react-dom`、`vite`、`typescript`、`tailwindcss`、`vitest`。不引入路由库（分享链接用 `URLSearchParams` 手写）、不引入状态库（`useReducer` 足够）、不引入图表库（评分环与条形用 SVG/CSS 手写）。

**模块**：
```
src/
  pages/Home.tsx        输入页：URL、token、示例仓库
  pages/Report.tsx      报告页：?repo=&ref=
  components/           ScoreGauge / DimensionBars / RiskList / FileTree / Progress / ErrorPanel
  core/github.ts        请求封装：token、超时、重试、错误映射、配额头解析、并发闸门
  core/collect.ts       tree → 选文件 → 抓内容
  core/rules/{doc,deps,scripts,paths,secrets}.ts + index.ts
  core/score.ts         加权扣分 + 等级
  core/report.ts        组装 Report、生成分享参数
  core/export.ts        Markdown / JSON
  core/cache.ts         localStorage：owner/repo → {sha, scannedAt, score}
  core/format.ts        路径/大小/时间格式化
  types.ts
```

**数据模型**：
```ts
type Severity = 'blocker' | 'warn' | 'info';
type Dimension = 'doc' | 'deps' | 'scripts' | 'portability' | 'security';

interface Finding {
  id: string;              // DOC-01
  dimension: Dimension;
  severity: Severity;
  title: string;
  file?: string;
  line?: number;
  snippet?: string;        // 脱敏后最多 160 字符
  fix?: string;
  penalty: number;         // 0 表示只提示
}

interface DimensionScore { dimension: Dimension; max: number; score: number; checked: number; total: number; }
interface Report {
  repo: { owner: string; name: string; url: string; defaultBranch: string; sizeKb: number; license: string | null; archived: boolean };
  commit: string;          // 被扫描的 sha
  scannedAt: string;       // ISO
  truncated: boolean;
  findings: Finding[];
  scores: DimensionScore[];
  total: number;           // 0-100
  grade: 'ready' | 'minor' | 'needs-work' | 'high-risk';
  unchecked: string[];     // 未检查项说明
}
```

## 10. 错误与降级

| 情况 | 处理 |
|---|---|
| URL 非法 / 非 GitHub | 输入框内联提示，说明支持的格式 |
| 404 | “仓库不存在或为私有；私有仓库请填 token” |
| 403 限流 | 显示剩余配额与重置时间，引导填 token，不清空已有结果 |
| 403 无权限（私有未授权） | “需要 token 才能读取私有仓库” |
| 空仓库 / 无 commit | “仓库为空或未初始化” |
| tree 过大 / 超过 2000 路径 | 截断分析并在报告顶部黄条提示 |
| 单个 raw 抓取失败 | 该文件标记“未检查”，继续其余；扫描结束汇总 |
| 网络中断 | 单请求重试 2 次（指数退避 300ms/900ms），仍失败则整体报错并提供“重试”按钮 |
| 规则内部异常 | 捕获后该规则标记 `error`，其余规则照常，报告底部注明“N 条规则未完成” |

原则：**任何单点失败都不能让整页白屏。**

## 11. 测试策略

- 单元测试（`vitest`）：`parseRepoUrl` 五种输入 + 三种非法输入；五类规则各 ≥ 3 个正例/反例；`score` 的边界（全满分、全扣光、部分未检查）；`export` 的 Markdown 结构。
- 测试数据：`src/core/rules/__fixtures__/` 下用内存对象模拟文件树与内容，**不依赖网络**，保证 `npm test` 可离线通过。
- 手动验收：拿 3 个真实仓库跑（一个规范的前端项目、一个含 `.bat` 的 Windows 项目、一个故意植入硬编码路径与假密钥的仓库）；第三个仓库由我用脚本生成，放在 `examples/leaky-repo/` 供复现。
- 命令：`npm test`、`npm run build`、`npm run dev` 三者都必须通过并贴输出。

## 12. 更新追踪

**本期实现（轻量）**：
1. 扫描成功后把 `{sha, scannedAt, total}` 写入 `localStorage`，键 `dsh-health:<owner>/<repo>`。
2. 再次扫描先取默认分支最新 sha：相同 → 顶部提示“内容未变（commit abcd123），复用上次结果”，并提供“仍要重新扫描”。
3. 不同 → 调 1 次 `compare/{base}...{head}` 取 `ahead_by`，显示“距上次扫描新增 N 个 commit”，然后正常重新扫描（不做文件级增量）。

**README 中需写清的生产化设计**（本期不实现）：
- **怎么发现更新**：定时任务 + GitHub Webhook（push 事件）触发；单机用 cron 轮询 `commits?path=` 的 `Last-Modified` 或条件请求（ETag / If-None-Match），304 不计费。
- **怎么避免全量重算**：以 commit 为版本号缓存报告；按 tree 的 blob sha 建文件指纹，只有 sha 变化的文件重新抓取与跑规则；评分按维度局部重算。
- **怎么标注 commit**：报告页与导出文件都固定写上 `owner/repo@sha`，缓存键包含 sha，保证同一份报告永久可复现。
- **失败与限流兜底**：请求队列 + 令牌桶（无 token 1 req/s，有 token 5 req/s）；403 时读 `X-RateLimit-Reset` 做退避重试，超阈值降级为“仅路径分析”；缓存命中优先，失败不回写缓存。

## 13. 交付物

| 交付物 | 说明 |
|---|---|
| `README.md` | 项目介绍、截图、在线体验链接（如有）、本地运行三步、规则与评分说明、更新追踪设计（第 12 节）、已知限制 |
| `AI_USAGE.md` | 用了哪些 AI 工具、怎么验证 AI 输出、**至少 1 条“AI 答错但被我发现”的记录** |
| `docs/superpowers/specs/` | 本设计文档（`2026-11-27-git-repo-health-check-design.md`） |
| `examples/leaky-repo/` | 故意含硬编码路径 + 假密钥的样例仓库，供演示与测试 |
| 静态构建 | `npm run build` 产出 `dist/`，可一键部署 Vercel/Pages |
| 源码 | TS strict，`npm test` 通过 |

## 14. 里程碑（每个都可独立验收）

| 里程碑 | 内容 | 验收 |
|---|---|---|
| **M1 打通链路** | 项目脚手架、URL 解析、GitHub 客户端、tree 抓取、原始报告页（JSON 直出） | `npm run dev` 输入一个真实仓库，页面上能看到真实 commit sha 和文件数 |
| **M2 规则引擎** | 五类规则 + 评分 + 单测 | `npm test` 全绿；对 `examples/leaky-repo` 能输出预期的 blocker |
| **M3 报告可视化** | 输入页/报告页、评分环、维度条、风险清单筛选、文件树、分享链接、导出 | 截图可讲清一个真实仓库的风险；分享链接在新标签页可复现 |
| **M4 收尾** | 更新追踪缓存、错误态与空态、README、AI_USAGE、部署配置、移动端可读性 | 三份文档齐、`npm run build` 通过、在线链接（如部署）可访问 |

## 15. 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| 无 token 配额 60 次/小时 | 演示时被限流 | tree 一次取全量；raw 不吃配额；界面显示剩余配额 |
| 正则误报（把示例密钥当真） | 报告不可信 | 占位符降级为 info；注释降级；每类命中上限；证据片段可点开人工复核 |
| 大仓库超时 | 卡死 | 2000 路径 / 300 文件 / 512KB 三重上限 + 截断提示 |
| 48 小时时间紧 | 做不完 | 里程碑严格排序，M3 之前不碰视觉细节；AI 加分项已砍掉 |
| 评审无网络或网络受限 | 打不开 | `examples/leaky-repo` 离线可用；单元测试不依赖网络 |

## 16. 已定决策（可再改）

| 决策 | 取值 | 理由 |
|---|---|---|
| 架构 | 纯前端静态站 | 评审零部署成本，无密钥托管 |
| AI 加分项 | 不做 | 规则引擎可验证性优先 |
| 更新追踪 | 轻量实现 + README 设计 | 成本低、演示加分 |
| 输入范围 | 公开 GitHub + 可选 token | 覆盖私有仓库与配额问题 |
| 内容源 | raw → jsDelivr → Contents API 三级回退 | 国内网络下 raw.githubusercontent.com 常被阻断；三级回退保证弱网也能出报告 |
| 内容抓取上限 | 300 文件 / 2000 路径 / 512KB | 兼顾问覆盖率与速度 |
| 评分权重 | 文档 20 / 依赖 25 / 脚本 20 / 可移植 20 / 安全 15 | 接入视角：能不能跑 > 是否优雅 |
| LICENSE 计分 | 计入文档分（4 分） | 接入合规常见要求 |
