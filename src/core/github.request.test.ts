import { afterEach, describe, expect, it, vi } from 'vitest';
import { GitHubClient, GitHubError } from './github';

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init
  });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GitHubClient', () => {
  it('404 映射为 not-found', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    const client = new GitHubClient();
    await expect(client.getRepo({ owner: 'a', name: 'b' })).rejects.toMatchObject({ kind: 'not-found' });
  });

  it('403 且配额为 0 映射为 rate-limit 并带重置时间', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response('{}', {
            status: 403,
            headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1700000000' }
          })
      )
    );
    const client = new GitHubClient();
    const error = await client.getRepo({ owner: 'a', name: 'b' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitHubError);
    expect((error as GitHubError).kind).toBe('rate-limit');
    expect((error as GitHubError).resetAt).toBe(1700000000 * 1000);
  });

  it('tree 过滤掉非 blob 条目并映射字段', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json({
          truncated: false,
          tree: [
            { path: 'src', type: 'tree', sha: 't1' },
            { path: 'src/a.ts', type: 'blob', sha: 'b1', size: 12 }
          ]
        })
      )
    );
    const client = new GitHubClient();
    const result = await client.getTree({ owner: 'a', name: 'b' }, 'main');
    expect(result.tree).toEqual([{ path: 'src/a.ts', sha: 'b1', size: 12 }]);
  });

  it('getHeadCommit 返回分支最新 commit sha', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ sha: 'abc123' })));
    await expect(new GitHubClient().getHeadCommit({ owner: 'a', name: 'b' }, 'main')).resolves.toBe('abc123');
  });

  it('网络错误重试 3 次后抛出 network', async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = new GitHubClient();
    await expect(client.getRepo({ owner: 'a', name: 'b' })).rejects.toMatchObject({ kind: 'network' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('携带 token 时发送 Authorization 头', async () => {
    const seen: RequestInit[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        seen.push(init ?? {});
        return json({ default_branch: 'main', size: 10, license: null, archived: false });
      })
    );
    await new GitHubClient('gh-token').getRepo({ owner: 'a', name: 'b' });
    expect((seen[0].headers as Record<string, string>).authorization).toBe('Bearer gh-token');
  });
});
