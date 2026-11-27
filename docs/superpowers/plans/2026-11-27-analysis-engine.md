# 分析引擎实施计划（M1 + M2）

> **给执行者：** 本计划按任务顺序执行，每步做完跑验证命令，再进入下一步。步骤用 `- [ ]` 勾选。计划之外的需求以 SPEC 为准，SPEC 与本计划冲突时以 SPEC 为准并回写本计划。

**Goal:** 做出一个能跑通的分析引擎：输入 GitHub 仓库地址，抓取文件、跑五类规则、算出 0–100 的接入就绪度评分，并给出一份可读的报告对象。

**Architecture:** 纯前端 SPA。`core/` 全是无 DOM 依赖的纯函数与模块，`pages/` 只负责输入与展示。规则引擎以「文件树 + 文件内容映射」为唯一输入，输出 `Finding[]`；评分只依赖 `Finding[]`，因此规则与评分都能离线单测。

**Tech Stack:** Vite 6 · React 19 · TypeScript 5（strict）· Tailwind 4 · Vitest 3

**Spec:** `docs/superpowers/specs/2026-11-27-git-repo-health-check-design.md`

## Global Constraints

- 依赖白名单（不得新增其他运行时依赖）：`react` `react-dom` `vite` `@vitejs/plugin-react` `typescript` `tailwindcss` `@tailwindcss/vite` `vitest` `@types/react` `@types/react-dom`
- 不引入路由库、状态库、图表库、HTTP 客户端库；路由用 `URLSearchParams`，图表用 SVG/CSS 手写。
- 抓取上限：需读内容的文件 **300** 个；路径扫描上限 **2000** 条；单文件 **> 512KB 跳过**（SPEC §8）。
- `npm test`、`npm run build` 必须始终通过；测试不依赖网络。
- 所有面向用户的文案为中文，错误必须说明「为什么 + 怎么办」。
- 仓库代码只读不执行：不得 `npm install` 被扫描仓库的依赖，不得运行其脚本。
- 提交信息用命令式，一次提交一个逻辑变更。

## 文件结构

```
package.json / tsconfig.json / vite.config.ts / index.html / .gitattributes
src/main.tsx                 React 挂载 + 全局样式
src/App.tsx                  页面切换（Home / Report）
src/index.css                Tailwind 入口
src/types.ts                 所有共享类型（单一事实来源）
src/core/github.ts           URL 解析、API 封装、错误类型、配额
src/core/collect.ts          tree → 优先级选文件 → 并发抓 raw
src/core/rules/types.ts      Rule / RuleContext 接口
src/core/rules/doc.ts        文档与启动完整性
src/core/rules/deps.ts       依赖可复现性
src/core/rules/scripts.ts    Windows 脚本
src/core/rules/paths.ts      硬编码路径
src/core/rules/secrets.ts    密钥与敏感信息
src/core/rules/index.ts      汇总导出 allRules
src/core/score.ts            维度扣分 + 总分 + 等级
src/core/report.ts           组装 Report
src/core/cache.ts            localStorage 扫描记录
src/core/format.ts           路径/大小/时间/片段脱敏
src/pages/Home.tsx           输入 + 进度 + 错误（M1 版本输出 JSON）
```

后续计划（不在本文件）：M3 报告可视化与导出（`Report.tsx`、`components/*`、`export.ts`）；M4 更新追踪 UI、错误态打磨、README、AI_USAGE。

---

### Task 1: 脚手架与 URL 解析

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitattributes`, `src/types.ts`, `src/core/github.ts`, `src/core/format.ts`, `src/main.tsx`, `src/App.tsx`, `src/index.css`
- Test: `src/core/github.test.ts`

**Interfaces:**
- Produces: `parseRepoUrl(input: string): ParseResult`；`type ParseResult = { ok: true; ref: RepoRef } | { ok: false; reason: string }`；`RepoRef = { owner: string; name: string }`；`formatBytes(n: number): string`；`maskSecret(s: string): string`

- [ ] **Step 1: 建脚手架**

`package.json`：

```json
{
  "name": "repo-health-check",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": { "react": "^19.0.0", "react-dom": "^19.0.0" },
  "devDependencies": {
    "@tailwindcss/vite": "^4.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@vitejs/plugin-react": "^4.3.4",
    "tailwindcss": "^4.0.0",
    "typescript": "^5.7.0",
    "vite": "^6.0.0",
    "vitest": "^3.0.0"
  }
}
```

`tsconfig.json`：

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "types": ["vitest/globals"],
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src"]
}
```

`vite.config.ts`：

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: { environment: 'node', globals: true, include: ['src/**/*.test.ts'] }
});
```

`.gitattributes`：`* text=auto eol=lf`

`index.html`：`<div id="root"></div>` + `/src/main.tsx` 脚本入口。

- [ ] **Step 2: 写失败测试**

`src/core/github.test.ts`：

```ts
import { describe, expect, it } from 'vitest';
import { parseRepoUrl } from './github';

describe('parseRepoUrl', () => {
  it('解析完整 https 地址', () => {
    expect(parseRepoUrl('https://github.com/facebook/react')).toEqual({ ok: true, ref: { owner: 'facebook', name: 'react' } });
  });
  it('解析无协议地址', () => {
    expect(parseRepoUrl('github.com/facebook/react')).toEqual({ ok: true, ref: { owner: 'facebook', name: 'react' } });
  });
  it('解析 owner/repo 简写', () => {
    expect(parseRepoUrl('facebook/react')).toEqual({ ok: true, ref: { owner: 'facebook', name: 'react' } });
  });
  it('去掉 .git 后缀', () => {
    expect(parseRepoUrl('https://github.com/facebook/react.git')).toEqual({ ok: true, ref: { owner: 'facebook', name: 'react' } });
  });
  it('忽略子路径（tree/main/...）', () => {
    expect(parseRepoUrl('https://github.com/facebook/react/tree/main/packages')).toEqual({ ok: true, ref: { owner: 'facebook', name: 'react' } });
  });
  it('拒绝非 GitHub 域名', () => {
    const r = parseRepoUrl('https://gitlab.com/a/b');
    expect(r.ok).toBe(false);
  });
  it('拒绝空输入', () => {
    expect(parseRepoUrl('   ').ok).toBe(false);
  });
  it('拒绝只有 owner 的地址', () => {
    expect(parseRepoUrl('https://github.com/facebook').ok).toBe(false);
  });
});
```

- [ ] **Step 3: 跑测试确认失败**

Run: `npm test -- src/core/github.test.ts`
Expected: FAIL，`parseRepoUrl is not a function`

- [ ] **Step 4: 实现最小代码**

`src/types.ts` 至少包含：

```ts
export type Severity = 'blocker' | 'warn' | 'info';
export type Dimension = 'doc' | 'deps' | 'scripts' | 'portability' | 'security';
export interface RepoRef { owner: string; name: string }
export type ParseResult = { ok: true; ref: RepoRef } | { ok: false; reason: string };
export interface FileEntry { path: string; size: number; sha: string }
export interface RepoFile { path: string; content: string | null; skipped?: 'binary' | 'too-large' | 'fetch-failed' }
export interface Finding {
  id: string; dimension: Dimension; severity: Severity; title: string;
  file?: string; line?: number; snippet?: string; fix?: string; penalty: number;
}
export interface DimensionScore { dimension: Dimension; max: number; score: number; checked: number; total: number }
export interface RepoMeta { owner: string; name: string; defaultBranch: string; sizeKb: number; license: string | null; archived: boolean }
export interface Report {
  repo: RepoMeta; commit: string; scannedAt: string; truncated: boolean;
  findings: Finding[]; scores: DimensionScore[]; total: number;
  grade: 'ready' | 'minor' | 'needs-work' | 'high-risk'; unchecked: string[];
}
```

`src/core/github.ts` 第一段：

```ts
import type { ParseResult, RepoRef } from '../types';

const GITHUB_HOSTS = new Set(['github.com', 'www.github.com']);
const SHORT_FORM = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const NAME_PART = /^[A-Za-z0-9_.-]+$/;

function validate(owner: string, name: string): ParseResult {
  const cleanName = name.replace(/\.git$/i, '');
  if (!NAME_PART.test(owner) || !NAME_PART.test(cleanName)) {
    return { ok: false, reason: '仓库地址包含非法字符，只支持字母、数字、-、_、.' };
  }
  if (!owner || !cleanName) return { ok: false, reason: '地址里缺少 owner/repo' };
  return { ok: true, ref: { owner, name: cleanName } };
}

export function parseRepoUrl(input: string): ParseResult {
  const raw = input.trim();
  if (!raw) return { ok: false, reason: '请输入 GitHub 仓库地址' };
  if (SHORT_FORM.test(raw)) {
    const [owner, name] = raw.split('/');
    return validate(owner, name);
  }
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try { url = new URL(withScheme); } catch { return { ok: false, reason: '无法解析这个地址，请检查是否完整' }; }
  if (!GITHUB_HOSTS.has(url.hostname.toLowerCase())) {
    return { ok: false, reason: '目前只支持 github.com 的公开仓库' };
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return { ok: false, reason: '地址里缺少仓库名，格式应为 github.com/owner/repo' };
  return validate(parts[0], parts[1]);
}
```

`src/core/format.ts`：

```ts
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function maskSecret(value: string): string {
  if (value.length <= 8) return '***';
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}
```

- [ ] **Step 5: 跑测试与构建**

Run: `npm test -- src/core/github.test.ts` → PASS
Run: `npm run build` → 通过

- [ ] **Step 6: 提交**

```bash
git add -A
git commit -m "feat: 初始化 Vite+React 脚手架并实现仓库地址解析"
```

---

### Task 2: GitHub API 客户端

**Files:**
- Modify: `src/core/github.ts`
- Test: `src/core/github.request.test.ts`

**Interfaces:**
- Consumes: `parseRepoUrl`
- Produces:
  - `class GitHubError extends Error { kind: 'not-found'|'rate-limit'|'unauthorized'|'forbidden'|'network'|'unknown'; resetAt?: number }`
  - `class GitHubClient { constructor(token?: string); getRepo(ref: RepoRef): Promise<RepoMeta>; getTree(ref: RepoRef, branch: string): Promise<{ tree: FileEntry[]; truncated: boolean }>; getHeadCommit(ref: RepoRef, branch: string): Promise<string>; getCompare(ref: RepoRef, base: string, head: string): Promise<{ aheadBy: number }>; getRateLimit(): Promise<{ remaining: number; resetAt: number }> }`

- [ ] **Step 1: 写失败测试（用 stub fetch，不联网）**

```ts
import { describe, expect, it, vi, afterEach } from 'vitest';
import { GitHubClient, GitHubError } from './github';

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' }, ...init });

afterEach(() => vi.unstubAllGlobals());

describe('GitHubClient', () => {
  it('404 映射为 not-found', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    const c = new GitHubClient();
    await expect(c.getRepo({ owner: 'a', name: 'b' })).rejects.toMatchObject({ kind: 'not-found' });
  });

  it('403 且配额为 0 映射为 rate-limit 并带重置时间', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', {
      status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1700000000' }
    })));
    const c = new GitHubClient();
    const err = await c.getRepo({ owner: 'a', name: 'b' }).catch((e) => e);
    expect(err).toBeInstanceOf(GitHubError);
    expect(err.kind).toBe('rate-limit');
    expect(err.resetAt).toBe(1700000000 * 1000);
  });

  it('tree 过滤掉非 blob 条目并映射字段', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ truncated: false, tree: [
      { path: 'src', type: 'tree', sha: 't1' },
      { path: 'src/a.ts', type: 'blob', sha: 'b1', size: 12 }
    ]})));
    const c = new GitHubClient();
    const r = await c.getTree({ owner: 'a', name: 'b' }, 'main');
    expect(r.tree).toEqual([{ path: 'src/a.ts', sha: 'b1', size: 12 }]);
  });

  it('getHeadCommit 返回分支最新 commit sha', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ sha: 'abc123' })));
    await expect(new GitHubClient().getHeadCommit({ owner: 'a', name: 'b' }, 'main')).resolves.toBe('abc123');
  });

  it('网络错误重试后抛出 network', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    const c = new GitHubClient();
    await expect(c.getRepo({ owner: 'a', name: 'b' })).rejects.toMatchObject({ kind: 'network' });
    expect((fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(3);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- src/core/github.request.test.ts`
Expected: FAIL，`GitHubClient` 未导出

- [ ] **Step 3: 实现**

```ts
export type GitHubErrorKind = 'not-found' | 'rate-limit' | 'unauthorized' | 'forbidden' | 'network' | 'unknown';

export class GitHubError extends Error {
  constructor(readonly kind: GitHubErrorKind, message: string, readonly resetAt?: number) {
    super(message);
    this.name = 'GitHubError';
  }
}

const API = 'https://api.github.com';
const RETRY_DELAYS = [300, 900];

export class GitHubClient {
  constructor(private readonly token?: string) {}

  private async request<T>(path: string): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/vnd.github+json' };
    if (this.token) headers.authorization = `Bearer ${this.token}`;

    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await fetch(`${API}${path}`, { headers });
      } catch {
        if (attempt >= RETRY_DELAYS.length) throw new GitHubError('network', '网络请求失败，请检查网络后重试');
        await new Promise((r) => setTimeout(r, RETRY_DELAYS[attempt]));
        continue;
      }
      if (res.ok) return (await res.json()) as T;
      if (res.status === 401) throw new GitHubError('unauthorized', 'Token 无效或已过期，请重新填写');
      if (res.status === 404) throw new GitHubError('not-found', '仓库不存在或为私有；私有仓库需要填写 Token');
      if (res.status === 403 || res.status === 429) {
        const resetAt = Number(res.headers.get('x-ratelimit-reset') ?? 0) * 1000 || undefined;
        if (res.headers.get('x-ratelimit-remaining') === '0') {
          throw new GitHubError('rate-limit', 'API 配额已用尽，请稍后重试或填写 Token 提升配额', resetAt);
        }
        throw new GitHubError('forbidden', '该仓库拒绝访问（可能为私有或已归档）');
      }
      throw new GitHubError('unknown', `GitHub 返回了未预期的状态码 ${res.status}`);
    }
  }

  async getRepo(ref: RepoRef): Promise<RepoMeta> {
    const d = await this.request<{ default_branch: string; size: number; license: { spdx_id: string } | null; archived: boolean }>(`/repos/${ref.owner}/${ref.name}`);
    return {
      owner: ref.owner, name: ref.name, defaultBranch: d.default_branch,
      sizeKb: d.size, license: d.license?.spdx_id ?? null, archived: d.archived
    };
  }

  async getTree(ref: RepoRef, branch: string): Promise<{ tree: FileEntry[]; truncated: boolean }> {
    const d = await this.request<{ truncated: boolean; tree: Array<{ path: string; type: string; sha: string; size?: number }> }>(
      `/repos/${ref.owner}/${ref.name}/git/trees/${encodeURIComponent(branch)}?recursive=1`
    );
    return {
      truncated: d.truncated,
      tree: d.tree.filter((e) => e.type === 'blob').map((e) => ({ path: e.path, sha: e.sha, size: e.size ?? 0 }))
    };
  }

  async getHeadCommit(ref: RepoRef, branch: string): Promise<string> {
    const d = await this.request<{ sha: string }>(`/repos/${ref.owner}/${ref.name}/commits/${encodeURIComponent(branch)}`);
    return d.sha;
  }

  async getCompare(ref: RepoRef, base: string, head: string): Promise<{ aheadBy: number }> {
    const d = await this.request<{ ahead_by: number }>(`/repos/${ref.owner}/${ref.name}/compare/${base}...${head}`);
    return { aheadBy: d.ahead_by };
  }

  async getRateLimit(): Promise<{ remaining: number; resetAt: number }> {
    const d = await this.request<{ resources: { core: { remaining: number; reset: number } } }>('/rate_limit');
    return { remaining: d.resources.core.remaining, resetAt: d.resources.core.reset * 1000 };
  }
}
```

- [ ] **Step 4: 跑测试**

Run: `npm test` → 全部 PASS
Run: `npm run build` → 通过

- [ ] **Step 5: 提交**

```bash
git add -A
git commit -m "feat: 封装 GitHub API 客户端与错误映射"
```

---

### Task 3: 文件选择与并发抓取

**Files:**
- Create: `src/core/collect.ts`
- Test: `src/core/collect.test.ts`

**Interfaces:**
- Consumes: `GitHubClient.getTree`、`FileEntry`、`RepoFile`
- Produces:
  - `selectFiles(tree: FileEntry[], limit?: number): FileEntry[]`
  - `collectContent(ref: RepoRef, shaForPath: (path: string) => string, files: FileEntry[], opts?: { token?: string; limit?: number }): Promise<{ files: Map<string, RepoFile>; unchecked: string[] }>`
  - `isTextPath(path: string): boolean`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest';
import { isTextPath, selectFiles } from './collect';

const file = (path: string, size = 100): FileEntry => ({ path, size, sha: `sha-${path}` });

describe('selectFiles', () => {
  it('README、清单、脚本、.env 优先于普通源码', () => {
    const tree = [file('src/a.ts'), file('package.json'), file('README.md'), file('run.bat'), file('.env')];
    const picked = selectFiles(tree, 3).map((f) => f.path);
    expect(picked).toEqual(['README.md', 'package.json', 'run.bat']);
  });
  it('跳过 lock 文件内容（体积大且无需读取）', () => {
    const picked = selectFiles([file('package-lock.json'), file('README.md')], 10).map((f) => f.path);
    expect(picked).toEqual(['README.md']);
  });
  it('遵守数量上限', () => {
    const tree = Array.from({ length: 50 }, (_, i) => file(`src/f${i}.ts`));
    expect(selectFiles(tree, 10)).toHaveLength(10);
  });
});

describe('isTextPath', () => {
  it('常见源码为文本', () => expect(isTextPath('src/a.ts')).toBe(true));
  it('图片为二进制', () => expect(isTextPath('logo.png')).toBe(false));
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- src/core/collect.test.ts` → FAIL

- [ ] **Step 3: 实现**

```ts
const MANIFESTS = new Set(['package.json', 'requirements.txt', 'pyproject.toml', 'go.mod', 'Cargo.toml', 'Gemfile', 'composer.json']);
const LOCK_FILES = new Set(['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'poetry.lock', 'Cargo.lock', 'go.sum', 'Gemfile.lock']);
const BINARY_EXT = new Set(['png','jpg','jpeg','gif','webp','ico','pdf','zip','gz','tgz','woff','woff2','ttf','otf','mp4','mp3','wasm','exe','dll']);
const EXCLUDED_DIR = /^(node_modules|dist|build|out|vendor|\.git)\//;
const CONTENT_LIMIT_BYTES = 512 * 1024;
const CONCURRENCY = 6;

export function isTextPath(path: string): boolean {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return !BINARY_EXT.has(ext);
}

const PRIORITY: Array<{ score: number; test: (path: string) => boolean }> = [
  { score: 100, test: (p) => /^(README|readme)(\.md|\.markdown)?$/.test(p) },
  { score: 95, test: (p) => MANIFESTS.has(p) },
  { score: 90, test: (p) => /\.(bat|cmd|ps1|vbs)$/i.test(p) },
  { score: 88, test: (p) => p === '.env.example' || p === '.env.sample' },
  { score: 85, test: (p) => /^\.env($|\.)/.test(p) },
  { score: 70, test: (p) => /^(src|app|lib|bin)\/.+\.(ts|tsx|js|jsx|py|go|rs)$/.test(p) },
  { score: 10, test: () => true }
];

export function selectFiles(tree: FileEntry[], limit = 300): FileEntry[] {
  return tree
    .filter((f) => isTextPath(f.path) && !LOCK_FILES.has(f.path) && !EXCLUDED_DIR.test(f.path))
    .map((f) => ({ entry: f, score: PRIORITY.find((p) => p.test(f.path))!.score }))
    .sort((a, b) => b.score - a.score || a.entry.path.localeCompare(b.entry.path))
    .slice(0, limit)
    .map((x) => x.entry);
}

export async function collectContent(
  ref: RepoRef,
  shaForPath: (path: string) => string,
  files: FileEntry[],
  opts: { token?: string } = {}
): Promise<{ files: Map<string, RepoFile>; unchecked: string[] }> {
  const out = new Map<string, RepoFile>();
  const unchecked: string[] = [];
  const queue = [...files];

  const worker = async () => {
    while (queue.length) {
      const file = queue.shift()!;
      if (file.size > CONTENT_LIMIT_BYTES) {
        out.set(file.path, { path: file.path, content: null, skipped: 'too-large' });
        unchecked.push(`${file.path}（超过 512KB，未检查）`);
        continue;
      }
      try {
        const res = await fetch(
          `https://raw.githubusercontent.com/${ref.owner}/${ref.name}/${shaForPath(file.path)}/${file.path}`,
          opts.token ? { headers: { authorization: `Bearer ${opts.token}` } } : undefined
        );
        if (!res.ok) throw new Error(String(res.status));
        out.set(file.path, { path: file.path, content: await res.text() });
      } catch {
        out.set(file.path, { path: file.path, content: null, skipped: 'fetch-failed' });
        unchecked.push(`${file.path}（抓取失败，未检查）`);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  return { files: out, unchecked };
}
```

要点：
- 优先级按 SPEC §6 的规则需求排序：README 100、依赖清单 95、Windows 脚本 90、`.env*` 85~88、入口源码 70、其余文本 10；同分按路径字典序，保证结果可复现。
- 锁文件、`node_modules/`、`dist/`、`build/`、`.git/`、二进制文件一律不读内容。
- `selectFiles` 返回顺序即抓取顺序，便于进度展示与截断提示。

`selectFiles` 返回按「优先级降序、同优先级按路径字典序」排序的结果。

- [ ] **Step 4: 跑测试**

Run: `npm test` → PASS

- [ ] **Step 5: 提交**

```bash
git add -A
git commit -m "feat: 实现文件优先级选择与并发内容抓取"
```

---

### Task 4: 规则引擎骨架 + 文档规则

**Files:**
- Create: `src/core/rules/types.ts`, `src/core/rules/index.ts`, `src/core/rules/doc.ts`
- Test: `src/core/rules/doc.test.ts`, `src/core/rules/fixtures.ts`

**Interfaces:**
- Produces:
  - `interface RuleContext { ref: RepoRef; tree: FileEntry[]; files: Map<string, RepoFile> }`
  - `interface Rule { id: string; dimension: Dimension; run(ctx: RuleContext): Finding[] }`
  - `const docRules: Rule[]`；`const allRules: Rule[]`（Task 8 前依次追加）
  - `findByPath(ctx, matcher): RepoFile | undefined`、`textOf(file): string`（放 `rules/types.ts`）

- [ ] **Step 1: 写测试数据与失败测试**

`fixtures.ts` 提供 `makeCtx({ files: Record<string, string>, tree?: string[] })` 构造 `RuleContext`。

```ts
import { describe, expect, it } from 'vitest';
import { docRules } from './doc';
import { makeCtx } from './fixtures';

const run = (files: Record<string, string>) => docRules.flatMap((r) => r.run(makeCtx({ files })));

describe('文档规则', () => {
  it('没有 README 报 DOC-01 blocker', () => {
    expect(run({ 'package.json': '{}' }).some((f) => f.id === 'DOC-01' && f.severity === 'blocker')).toBe(true);
  });
  it('README 过短报 DOC-02', () => {
    const found = run({ 'README.md': '# x', 'package.json': '{}' });
    expect(found.some((f) => f.id === 'DOC-02')).toBe(true);
  });
  it('完整 README + LICENSE 不报 DOC-01/02/03', () => {
    const readme = '# Demo\n\n## Install\n\nnpm i\n\n## Usage\n\nnpm start\n' + 'x'.repeat(600);
    const found = run({ 'README.md': readme, 'LICENSE': 'MIT', 'package.json': '{}' });
    expect(found.some((f) => ['DOC-01', 'DOC-02', 'DOC-03'].includes(f.id))).toBe(false);
  });
  it('引用环境变量但无 .env.example 报 DOC-04', () => {
    const found = run({ 'README.md': '# a'.padEnd(600, 'x'), 'LICENSE': 'MIT', 'index.ts': 'process.env.API_URL' });
    expect(found.some((f) => f.id === 'DOC-04')).toBe(true);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- src/core/rules/doc.test.ts` → FAIL

- [ ] **Step 3: 实现**

接口文件：

```ts
export interface RuleContext { ref: RepoRef; tree: FileEntry[]; files: Map<string, RepoFile> }
export interface Rule { id: string; dimension: Dimension; run(ctx: RuleContext): Finding[] }
export function textOf(file: RepoFile | undefined): string { return file?.content ?? ''; }
export function findByPath(ctx: RuleContext, test: (path: string) => boolean): RepoFile | undefined {
  for (const [path, file] of ctx.files) if (test(path)) return file;
  return undefined;
}
```

`doc.ts` 四条规则：

| 规则 | 判定 | penalty | fix 文案 |
|---|---|---|---|
| DOC-01 | 根目录与 `docs/` 下都没有 `README.md`/`README` | 12 | 在根目录添加 README，至少包含安装与运行方式 |
| DOC-02 | README 内容 < 500 字符，或不同时包含 install/setup 与 run/start/usage 关键词 | 6 | 补充安装步骤与运行命令 |
| DOC-03 | 无 `LICENSE`/`LICENSE.md` | 4 | 添加 LICENSE，明确使用条款 |
| DOC-04 | 文本文件中出现 `process.env.` 或 `os.environ`，且无 `.env.example`/`.env.sample` | 2 | 提供 .env.example 列出所需环境变量 |

- [ ] **Step 4: 跑测试**

Run: `npm test` → PASS

- [ ] **Step 5: 提交**

```bash
git add -A
git commit -m "feat: 规则引擎骨架与文档完整性规则"
```

---

### Task 5: 依赖可复现性规则

**Files:**
- Create: `src/core/rules/deps.ts`
- Modify: `src/core/rules/index.ts`
- Test: `src/core/rules/deps.test.ts`

**Interfaces:**
- Produces: `const depsRules: Rule[]`；`allRules` 追加 depsRules

- [ ] **Step 1: 写失败测试**

```ts
const run = (files: Record<string, string>) => depsRules.flatMap((r) => r.run(makeCtx({ files })));

it('无任何依赖清单报 DEP-01 blocker', () => {
  expect(run({ 'README.md': 'x' }).some((f) => f.id === 'DEP-01' && f.severity === 'blocker')).toBe(true);
});
it('有 package.json 但无 lock 报 DEP-02', () => {
  expect(run({ 'package.json': '{"dependencies":{"react":"^19"}}' }).some((f) => f.id === 'DEP-02')).toBe(true);
});
it('有 lock 不报 DEP-02', () => {
  expect(run({ 'package.json': '{}', 'package-lock.json': '{}' }).some((f) => f.id === 'DEP-02')).toBe(false);
});
it('通配版本报 DEP-03', () => {
  const pkg = JSON.stringify({ dependencies: { a: '*', b: 'latest' } });
  expect(run({ 'package.json': pkg, 'package-lock.json': '{}' }).filter((f) => f.id === 'DEP-03')).toHaveLength(2);
});
it('postinstall 报 DEP-04', () => {
  const pkg = JSON.stringify({ scripts: { postinstall: 'node x.js' } });
  expect(run({ 'package.json': pkg, 'package-lock.json': '{}' }).some((f) => f.id === 'DEP-04')).toBe(true);
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- src/core/rules/deps.test.ts` → FAIL

- [ ] **Step 3: 实现**

- 清单集合：`package.json`、`requirements.txt`、`pyproject.toml`、`go.mod`、`Cargo.toml`、`Gemfile`、`composer.json`。
- 锁文件集合：`package-lock.json`、`pnpm-lock.yaml`、`yarn.lock`、`poetry.lock`、`go.sum`、`Cargo.lock`、`Gemfile.lock`。
- DEP-03 只解析 `package.json` 的 `dependencies`/`devDependencies`/`optionalDependencies`，值为 `*`/`latest`/`>=0`；JSON 解析失败时静默跳过（不误报）。
- DEP-04 检查 `scripts` 中 `preinstall|postinstall|prepare`。

- [ ] **Step 4: 跑测试并提交**

Run: `npm test` → PASS

```bash
git add -A
git commit -m "feat: 依赖可复现性规则"
```

---

### Task 6: Windows 脚本与硬编码路径规则

**Files:**
- Create: `src/core/rules/scripts.ts`, `src/core/rules/paths.ts`
- Modify: `src/core/rules/index.ts`
- Test: `src/core/rules/scripts.test.ts`, `src/core/rules/paths.test.ts`

**Interfaces:**
- Produces: `const scriptRules: Rule[]`；`const pathRules: Rule[]`；两者追加进 `allRules`

- [ ] **Step 1: 写失败测试**

```ts
// scripts.test.ts
it('存在 .bat 报 SCR-01（info，归可移植性）', () => {
  const f = scriptRules.flatMap((r) => r.run(makeCtx({ files: { 'run.bat': '@echo off' } })));
  expect(f.find((x) => x.id === 'SCR-01')?.dimension).toBe('portability');
});
it('只有 Windows 脚本、无启动入口报 SCR-02', () => {
  const f = scriptRules.flatMap((r) => r.run(makeCtx({ files: { 'start.bat': 'node app.js' } })));
  expect(f.some((x) => x.id === 'SCR-02')).toBe(true);
});
it('脚本含 cmd 专有命令报 SCR-03', () => {
  const f = scriptRules.flatMap((r) => r.run(makeCtx({ files: { 'copy.bat': 'copy a.txt b.txt' } })));
  expect(f.some((x) => x.id === 'SCR-03' && x.severity === 'warn')).toBe(true);
});

// paths.test.ts
it('盘符路径报 PATH-01 并带行号', () => {
  const f = pathRules.flatMap((r) => r.run(makeCtx({ files: { 'src/a.ts': "const p = 'C:\\\\data\\\\x';" } })));
  const hit = f.find((x) => x.id === 'PATH-01');
  expect(hit?.line).toBe(1);
});
it('/Users/ 路径报 PATH-02', () => {
  const f = pathRules.flatMap((r) => r.run(makeCtx({ files: { 'a.py': 'open("/Users/bob/x")' } })));
  expect(f.some((x) => x.id === 'PATH-02')).toBe(true);
});
it('lock 与 node_modules 不参与', () => {
  const f = pathRules.flatMap((r) => r.run(makeCtx({ files: { 'node_modules/a/index.js': "x='C:\\\\a'" } })));
  expect(f).toHaveLength(0);
});
```

- [ ] **Step 2: 跑测试确认失败** → FAIL

- [ ] **Step 3: 实现**

- SCR-01：存在 `.bat/.cmd/.ps1/.vbs`（按扩展名分类，每类一条），`dimension: 'portability'`，`penalty: 2`，`severity: 'info'`。
- SCR-02：有 Windows 脚本，但既无 `package.json` 的 `scripts.start`，也无 `scripts.dev`/`scripts.serve`。
- SCR-03：脚本内容匹配 `\b(copy|del|type|mkdir|rmdir|xcopy|set /p)\b` 或 `%~dp0`，每文件一条（最多 5 条），penalty 5。
- PATH-01/02/03：逐文件逐行正则匹配，产出带 `line` 与 `snippet`（`maskSecret` 前的原文截断到 160 字符）。
- 排除目录：`node_modules/`、`dist/`、`build/`、`.git/`、`__fixtures__/`、`fixtures/`。
- 单文件命中上限 5 条，超出追加一条“该文件另有 N 处命中”。

- [ ] **Step 4: 跑测试并提交**

Run: `npm test` → PASS

```bash
git add -A
git commit -m "feat: Windows 脚本与硬编码路径规则"
```

---

### Task 7: 密钥与敏感信息规则

**Files:**
- Create: `src/core/rules/secrets.ts`
- Modify: `src/core/rules/index.ts`
- Test: `src/core/rules/secrets.test.ts`

**Interfaces:**
- Produces: `const secretRules: Rule[]`；`allRules` 追加

- [ ] **Step 1: 写失败测试**

```ts
it('sk- 密钥报 SEC-01 blocker', () => {
  const f = secretRules.flatMap((r) => r.run(makeCtx({ files: { 'a.ts': 'const k = "sk-abcdefghijklmnopqrstuvwxyz012345"' } })));
  expect(f.some((x) => x.id === 'SEC-01' && x.severity === 'blocker')).toBe(true);
});
it('占位符降级为 SEC-06 info 且不扣分', () => {
  const f = secretRules.flatMap((r) => r.run(makeCtx({ files: { 'a.ts': 'const k = "sk-your-key-here"' } })));
  const hit = f.find((x) => x.id === 'SEC-06');
  expect(hit?.penalty).toBe(0);
});
it('.env 入库报 SEC-04', () => {
  const f = secretRules.flatMap((r) => r.run(makeCtx({ files: { '.env': 'API_KEY=abc' } })));
  expect(f.some((x) => x.id === 'SEC-04' && x.severity === 'blocker')).toBe(true);
});
it('私钥报 SEC-02', () => {
  const f = secretRules.flatMap((r) => r.run(makeCtx({ files: { 'id_rsa': '-----BEGIN RSA PRIVATE KEY-----' } })));
  expect(f.some((x) => x.id === 'SEC-02')).toBe(true);
});
it('证据片段必须脱敏', () => {
  const secret = 'sk-abcdefghijklmnopqrstuvwxyz012345';
  const f = secretRules.flatMap((r) => r.run(makeCtx({ files: { 'a.ts': `const k = "${secret}"` } })));
  const hit = f.find((x) => x.id === 'SEC-01')!;
  expect(hit.snippet).not.toContain(secret);
  expect(hit.snippet).toContain('sk-a');
});
```

- [ ] **Step 2: 跑测试确认失败** → FAIL

- [ ] **Step 3: 实现**

- 正则表（顺序匹配，命中即停，避免一条密钥报多个规则）：`sk-[A-Za-z0-9]{20,}`、`AKIA[0-9A-Z]{16}`、`AKID[A-Za-z0-9]{16,}`、`ghp_[A-Za-z0-9]{36}`、`github_pat_[A-Za-z0-9_]{22,}`、`-----BEGIN [A-Z ]*PRIVATE KEY-----`、`Bearer\s+[A-Za-z0-9._~+/=-]{20,}`。
- 占位符判定：值匹配 `your|example|xxx|placeholder|changeme|<.*>|\*\*\*|dummy` → 产出 SEC-06，`penalty: 0`。
- `.env` 判定：路径匹配 `^\.env$` 或以 `.env.` 开头且不以 `.example`/`.sample`/`.template` 结尾。
- 脱敏：`snippet` 中命中的密钥值用 `maskSecret` 替换后再输出，保证报告页不二次泄露。
- 注释行（`//`、`#`、`<!--`）命中时 severity 降一级（blocker→warn，warn→info）。

- [ ] **Step 4: 跑测试并提交**

Run: `npm test` → PASS

```bash
git add -A
git commit -m "feat: 密钥与敏感信息规则（含脱敏）"
```

---

### Task 8: 评分与报告组装

**Files:**
- Create: `src/core/score.ts`, `src/core/report.ts`
- Test: `src/core/score.test.ts`, `src/core/report.test.ts`

**Interfaces:**
- Consumes: `Finding[]`、`RepoMeta`
- Produces:
  - `scoreFindings(findings: Finding[], unchecked?: string[]): { scores: DimensionScore[]; total: number; grade: Report['grade'] }`
  - `buildReport(input: { repo: RepoMeta; commit: string; findings: Finding[]; truncated: boolean; unchecked: string[] }): Report`

- [ ] **Step 1: 写失败测试**

```ts
it('无 finding 时满分 100 且 ready', () => {
  const r = scoreFindings([]);
  expect(r.total).toBe(100);
  expect(r.grade).toBe('ready');
});
it('每个维度扣分不超过该维度满分', () => {
  const findings = Array.from({ length: 20 }, (_, i) => ({
    id: `SEC-0${i}`, dimension: 'security' as const, severity: 'blocker' as const,
    title: 't', penalty: 15
  }));
  const r = scoreFindings(findings);
  expect(r.scores.find((s) => s.dimension === 'security')!.score).toBe(0);
});
it('等级边界：90 ready / 89 minor / 74 needs-work / 59 high-risk', () => {
  expect(gradeFor(90)).toBe('ready');
  expect(gradeFor(89)).toBe('minor');
  expect(gradeFor(74)).toBe('needs-work');
  expect(gradeFor(59)).toBe('high-risk');
});
it('info 且 penalty 0 不扣分', () => {
  const f = [{ id: 'PATH-04', dimension: 'portability' as const, severity: 'info' as const, title: 't', penalty: 0 }];
  expect(scoreFindings(f).total).toBe(100);
});
```

- [ ] **Step 2: 跑测试确认失败** → FAIL

- [ ] **Step 3: 实现**

维度满分表（SPEC §7）：doc 20 / deps 25 / scripts 20 / portability 20 / security 15。

```ts
const MAX: Record<Dimension, number> = { doc: 20, deps: 25, scripts: 20, portability: 20, security: 15 };
export function gradeFor(total: number): Report['grade'] {
  if (total >= 90) return 'ready';
  if (total >= 75) return 'minor';
  if (total >= 60) return 'needs-work';
  return 'high-risk';
}
```

`scoreFindings`：按维度累加 `penalty`，`score = max(0, MAX[d] - sum)`；`total = round(Σscore)`；`checked/total` 由 `unchecked` 里该维度的计数推导（无则 `checked = total`）。

`buildReport`：组装 `Report`，`scannedAt` 用 `new Date().toISOString()`，findings 按 `severity`（blocker→warn→info）再按 `dimension` 排序。

- [ ] **Step 4: 跑测试并提交**

Run: `npm test` → PASS

```bash
git add -A
git commit -m "feat: 维度扣分评分模型与报告组装"
```

---

### Task 9: 首页打通（输入 → 扫描 → 原始报告）

**Files:**
- Create: `src/pages/Home.tsx`
- Modify: `src/App.tsx`, `src/main.tsx`, `src/index.css`
- Test: 手动验证（后续 M3 再补组件测试）

**Interfaces:**
- Consumes: `parseRepoUrl`、`GitHubClient`、`selectFiles`、`collectContent`、`allRules`、`scoreFindings`、`buildReport`
- Produces: `<Home />` 默认导出

- [ ] **Step 1: 实现最小页面**

状态机：`idle → resolving → tree → content → rules → done | error`。
界面元素：仓库输入框、Token 输入框（`type=password`，提示「仅存于当前标签页」）、扫描按钮、进度文案（阶段 + `已读 n/m`）、错误面板（区分 `not-found`/`rate-limit`/`unauthorized`/`network`，`rate-limit` 显示重置时间）、完成后 `<pre>` 输出 JSON 报告。

```tsx
const [state, setState] = useState<{ phase: Phase; message: string }>({ phase: 'idle', message: '' });
```

扫描主流程（写在 `runScan(repoUrl, token)` 里，供 M3 复用）：

```ts
const parsed = parseRepoUrl(repoUrl);
if (!parsed.ok) throw new Error(parsed.reason);
const client = new GitHubClient(token || undefined);
const meta = await client.getRepo(parsed.ref);
const [treeResult, headSha] = await Promise.all([
  client.getTree(parsed.ref, meta.defaultBranch),
  client.getHeadCommit(parsed.ref, meta.defaultBranch)
]);
const selected = selectFiles(treeResult.tree, 300);
const { files, unchecked } = await collectContent(
  parsed.ref,
  (path) => selected.find((f) => f.path === path)!.sha,
  selected,
  { token }
);
const failed: string[] = [];
const findings = allRules.flatMap((rule) => {
  try {
    return rule.run({ ref: parsed.ref, tree: treeResult.tree, files });
  } catch {
    failed.push(`规则 ${rule.id} 执行失败`);
    return [];
  }
});
const report = buildReport({
  repo: meta,
  commit: headSha,
  findings,
  truncated: treeResult.truncated,
  unchecked: [...unchecked, ...failed]
});
```

Token 只存当前标签页：初始化 `useState(() => sessionStorage.getItem('gh-token') ?? '')`，输入变化时 `sessionStorage.setItem('gh-token', v)`，并提供「清除」按钮。不得写入 `localStorage`。

- [ ] **Step 2: 手动验证**

Run: `npm run dev`
操作：输入 `https://github.com/vitejs/vite` → 扫描 → 看到 JSON，含 `total`、`findings.length > 0`、`commit` 不为空。
再输入 `https://github.com/this-repo-does-not-exist-xyz/nope` → 看到「仓库不存在或为私有」中文错误。

- [ ] **Step 3: 构建并提交**

Run: `npm run build` → 通过

```bash
git add -A
git commit -m "feat: 首页打通扫描链路并输出原始报告"
```

---

### Task 10: 端到端样例与验收

**Files:**
- Create: `examples/leaky-repo/README.md`、`examples/leaky-repo/package.json`、`examples/leaky-repo/run.bat`、`examples/leaky-repo/src/app.js`、`examples/leaky-repo/.env`
- Create: `AI_USAGE.md`（初版）
- Modify: `README.md`（初版：怎么跑）

**Interfaces:** 无新增

- [ ] **Step 1: 造样例仓库**

`src/app.js` 必须同时包含：盘符路径 `C:\Users\demo\data`、一个假 `sk-` 密钥、一行 `/Users/demo/project`。
`run.bat` 包含 `copy`。
`.env` 包含 `API_KEY=demo`。
`package.json` 故意不写锁文件、且 `dependencies` 用 `"*"`。

- [ ] **Step 2: 离线验证**

在 `examples/leaky-repo` 下用 `makeCtx` 读取真实文件跑 `allRules`，断言至少命中：`DOC-*`、`DEP-02`、`DEP-03`、`SCR-01`、`PATH-01`、`PATH-02`、`SEC-01`、`SEC-04`。

实现方式：新增 `src/core/rules/leaky.test.ts`，用 `fs.readFileSync` 读样例文件构造 `RuleContext`（Node 环境，vitest 默认可读文件系统）。

- [ ] **Step 3: 跑全量测试**

Run: `npm test` → 全部 PASS（含 leaky 用例）

- [ ] **Step 4: 写文档**

`README.md`：项目一句话、运行三步（`npm i` / `npm run dev` / 打开 3000 端口）、规则表链接到 SPEC、已知限制。
`AI_USAGE.md`：记录本计划编写过程中「AI 把两条口径写成互相矛盾」的问题及如何发现（SPEC 自查时的 4 处矛盾）。

- [ ] **Step 5: 提交**

```bash
git add -A
git commit -m "test: 添加泄漏样例仓库与端到端验收"
```

---

## 验收清单（本计划完成时）

- [ ] `npm test` 全绿，且不依赖网络
- [ ] `npm run build` 通过
- [ ] 输入真实仓库能看到完整 JSON 报告；输入错误地址看到中文可行动的错误
- [ ] `examples/leaky-repo` 命中全部预期规则
- [ ] 仓库里没有提交任何真实密钥（样例中的为假值）

## 后续（另起计划）

M3 报告可视化、分享链接、导出；M4 更新追踪 UI、错误态打磨、部署与文档收尾。
