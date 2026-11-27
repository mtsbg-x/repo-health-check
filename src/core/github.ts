import type { FileEntry, ParseResult, RepoMeta, RepoRef } from '../types';

const GITHUB_HOSTS = new Set(['github.com', 'www.github.com']);
const SHORT_FORM = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const NAME_PART = /^[A-Za-z0-9_.-]+$/;

function validate(owner: string, name: string): ParseResult {
  const cleanName = name.replace(/\.git$/i, '');
  if (!owner || !cleanName) return { ok: false, reason: '地址里缺少 owner/repo，格式应为 github.com/owner/repo' };
  if (!NAME_PART.test(owner) || !NAME_PART.test(cleanName)) {
    return { ok: false, reason: '仓库地址包含非法字符，只支持字母、数字、-、_、.' };
  }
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
  try {
    url = new URL(withScheme);
  } catch {
    return { ok: false, reason: '无法解析这个地址，请检查是否完整' };
  }

  if (!GITHUB_HOSTS.has(url.hostname.toLowerCase())) {
    return { ok: false, reason: '目前只支持 github.com 的公开仓库' };
  }

  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 2) {
    return { ok: false, reason: '地址里缺少仓库名，格式应为 github.com/owner/repo' };
  }

  return validate(parts[0], parts[1]);
}

export type GitHubErrorKind =
  | 'not-found'
  | 'rate-limit'
  | 'unauthorized'
  | 'forbidden'
  | 'network'
  | 'unknown';

export class GitHubError extends Error {
  readonly kind: GitHubErrorKind;
  readonly resetAt?: number;

  constructor(kind: GitHubErrorKind, message: string, resetAt?: number) {
    super(message);
    this.name = 'GitHubError';
    this.kind = kind;
    this.resetAt = resetAt;
  }
}

const API_BASE = 'https://api.github.com';
const RETRY_DELAYS_MS = [300, 900];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

interface RepoResponse {
  default_branch: string;
  size: number;
  license: { spdx_id: string } | null;
  archived: boolean;
}

interface TreeResponse {
  truncated: boolean;
  tree: Array<{ path: string; type: string; sha: string; size?: number }>;
}

export class GitHubClient {
  private readonly token?: string;

  constructor(token?: string) {
    this.token = token;
  }

  private async request<T>(path: string): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/vnd.github+json' };
    if (this.token) headers.authorization = `Bearer ${this.token}`;

    for (let attempt = 0; ; attempt += 1) {
      let response: Response;
      try {
        response = await fetch(`${API_BASE}${path}`, { headers });
      } catch {
        if (attempt >= RETRY_DELAYS_MS.length) {
          throw new GitHubError('network', '网络请求失败，请检查网络后重试');
        }
        await sleep(RETRY_DELAYS_MS[attempt]);
        continue;
      }

      if (response.ok) return (await response.json()) as T;

      if (response.status === 401) {
        throw new GitHubError('unauthorized', 'Token 无效或已过期，请重新填写');
      }
      if (response.status === 404) {
        throw new GitHubError('not-found', '仓库不存在或为私有；私有仓库需要填写 Token');
      }
      if (response.status === 403 || response.status === 429) {
        const resetSeconds = Number(response.headers.get('x-ratelimit-reset') ?? 0);
        const resetAt = resetSeconds > 0 ? resetSeconds * 1000 : undefined;
        if (response.headers.get('x-ratelimit-remaining') === '0') {
          throw new GitHubError('rate-limit', 'API 配额已用尽，请稍后重试或填写 Token 提升配额', resetAt);
        }
        throw new GitHubError('forbidden', '该仓库拒绝访问（可能为私有或已归档）');
      }

      throw new GitHubError('unknown', `GitHub 返回了未预期的状态码 ${response.status}`);
    }
  }

  async getRepo(ref: RepoRef): Promise<RepoMeta> {
    const data = await this.request<RepoResponse>(`/repos/${ref.owner}/${ref.name}`);
    return {
      owner: ref.owner,
      name: ref.name,
      defaultBranch: data.default_branch,
      sizeKb: data.size,
      license: data.license?.spdx_id ?? null,
      archived: data.archived
    };
  }

  async getTree(ref: RepoRef, branch: string): Promise<{ tree: FileEntry[]; truncated: boolean }> {
    const data = await this.request<TreeResponse>(
      `/repos/${ref.owner}/${ref.name}/git/trees/${encodeURIComponent(branch)}?recursive=1`
    );
    return {
      truncated: data.truncated,
      tree: data.tree
        .filter((entry) => entry.type === 'blob')
        .map((entry) => ({ path: entry.path, sha: entry.sha, size: entry.size ?? 0 }))
    };
  }

  async getHeadCommit(ref: RepoRef, branch: string): Promise<string> {
    const data = await this.request<{ sha: string }>(
      `/repos/${ref.owner}/${ref.name}/commits/${encodeURIComponent(branch)}`
    );
    return data.sha;
  }

  async getCompare(ref: RepoRef, base: string, head: string): Promise<{ aheadBy: number }> {
    const data = await this.request<{ ahead_by: number }>(
      `/repos/${ref.owner}/${ref.name}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`
    );
    return { aheadBy: data.ahead_by };
  }

  async getRateLimit(): Promise<{ remaining: number; resetAt: number }> {
    const data = await this.request<{ resources: { core: { remaining: number; reset: number } } }>('/rate_limit');
    return { remaining: data.resources.core.remaining, resetAt: data.resources.core.reset * 1000 };
  }
}
