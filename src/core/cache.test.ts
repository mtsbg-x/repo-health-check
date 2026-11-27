import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Report } from '../types';
import { cacheKey, clearCachedReport, loadCachedReport, saveCachedReport } from './cache';

const report: Report = {
  repo: { owner: 'a', name: 'b', defaultBranch: 'main', sizeKb: 1, license: 'MIT', archived: false },
  commit: 'sha1',
  scannedAt: '2026-11-27T00:00:00.000Z',
  truncated: false,
  findings: [],
  scores: [],
  total: 100,
  grade: 'ready',
  unchecked: ['x']
};

function stubStorage(): void {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key)
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('扫描缓存', () => {
  it('缓存键包含版本与 owner/repo', () => {
    expect(cacheKey({ owner: 'vitejs', name: 'vite' })).toBe('rhc:scan:v2:vitejs/vite');
  });

  it('保存后能读回同一份报告', () => {
    stubStorage();
    saveCachedReport({ owner: 'a', name: 'b' }, { sha: 'sha1', savedAt: report.scannedAt, report });
    const loaded = loadCachedReport({ owner: 'a', name: 'b' });
    expect(loaded?.sha).toBe('sha1');
    expect(loaded?.report.total).toBe(100);
  });

  it('没有缓存时返回 null', () => {
    stubStorage();
    expect(loadCachedReport({ owner: 'x', name: 'y' })).toBeNull();
  });

  it('清除后读不到', () => {
    stubStorage();
    saveCachedReport({ owner: 'a', name: 'b' }, { sha: 'sha1', savedAt: report.scannedAt, report });
    clearCachedReport({ owner: 'a', name: 'b' });
    expect(loadCachedReport({ owner: 'a', name: 'b' })).toBeNull();
  });

  it('localStorage 不可用时不抛错', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(() => saveCachedReport({ owner: 'a', name: 'b' }, { sha: 's', savedAt: '', report })).not.toThrow();
    expect(loadCachedReport({ owner: 'a', name: 'b' })).toBeNull();
  });
});
