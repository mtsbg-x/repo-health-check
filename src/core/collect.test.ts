import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FileEntry } from '../types';
import { collectContent, isTextPath, selectFiles } from './collect';

const entry = (path: string, size = 100): FileEntry => ({ path, size, sha: `sha-${path}` });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('selectFiles', () => {
  it('README、清单、脚本、.env 优先于普通源码', () => {
    const tree = [
      entry('src/a.ts'),
      entry('package.json'),
      entry('README.md'),
      entry('run.bat'),
      entry('.env')
    ];
    expect(selectFiles(tree, 3).map((file) => file.path)).toEqual(['README.md', 'package.json', 'run.bat']);
  });

  it('跳过 lock 文件内容', () => {
    const tree = [entry('package-lock.json'), entry('README.md')];
    expect(selectFiles(tree, 10).map((file) => file.path)).toEqual(['README.md']);
  });

  it('遵守数量上限', () => {
    const tree = Array.from({ length: 50 }, (_, index) => entry(`src/f${index}.ts`));
    expect(selectFiles(tree, 10)).toHaveLength(10);
  });

  it('排除 node_modules 与二进制文件', () => {
    const tree = [entry('node_modules/a/index.js'), entry('logo.png'), entry('README.md')];
    expect(selectFiles(tree, 10).map((file) => file.path)).toEqual(['README.md']);
  });
});

describe('isTextPath', () => {
  it('常见源码为文本', () => {
    expect(isTextPath('src/a.ts')).toBe(true);
  });
  it('图片为二进制', () => {
    expect(isTextPath('logo.png')).toBe(false);
  });
});

describe('collectContent', () => {
  it('成功抓取内容', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('hello', { status: 200 })));
    const result = await collectContent({ owner: 'a', name: 'b' }, 'commit123', [entry('README.md')]);
    expect(result.files.get('README.md')?.content).toBe('hello');
    expect(result.unchecked).toEqual([]);
  });

  it('超过 512KB 的文件标记 too-large 且不发请求', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const result = await collectContent({ owner: 'a', name: 'b' }, 'commit123', [entry('big.txt', 600 * 1024)]);
    expect(result.files.get('big.txt')?.skipped).toBe('too-large');
    expect(result.unchecked).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('抓取失败的文件标记 fetch-failed 并计入未检查', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
    const result = await collectContent({ owner: 'a', name: 'b' }, 'commit123', [entry('a.txt')]);
    expect(result.files.get('a.txt')?.skipped).toBe('fetch-failed');
    expect(result.unchecked[0]).toContain('抓取失败');
  });

  it('raw 不可达时自动回退到 jsDelivr', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        if (url.includes('raw.githubusercontent.com')) return new Response('', { status: 500 });
        return new Response('hello', { status: 200 });
      })
    );
    const result = await collectContent({ owner: 'a', name: 'b' }, 'commit123', [entry('README.md')]);
    expect(result.source).toBe('jsdelivr');
    expect(result.files.get('README.md')?.content).toBe('hello');
    expect(calls.some((url) => url.includes('cdn.jsdelivr.net'))).toBe(true);
  });

  it('三个源都不可达时不产生任何内容', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
    const result = await collectContent({ owner: 'a', name: 'b' }, 'commit123', [
      entry('README.md'),
      entry('package.json')
    ]);
    expect(result.fetched).toBe(0);
    expect([...result.files.values()].every((file) => file.skipped === 'fetch-failed')).toBe(true);
    expect(result.unchecked).toHaveLength(2);
  });

  it('内容地址使用 commit sha 而不是文件 blob sha（回归）', async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        urls.push(String(input));
        return new Response('x', { status: 200 });
      })
    );
    await collectContent({ owner: 'a', name: 'b' }, 'commit123', [entry('README.md')]);
    expect(urls[0]).toContain('/commit123/README.md');
    expect(urls[0]).not.toContain('sha-README.md');
  });
});
