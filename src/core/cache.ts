import type { Report, RepoRef } from '../types';

export interface CachedScan {
  sha: string;
  savedAt: string;
  report: Report;
}

const PREFIX = 'rhc:scan:';
const MAX_UNCHECKED = 200;

/**
 * 规则或评分口径变化时递增：旧缓存自动失效，避免升级后继续展示过期结论。
 * v2：收紧 PATH-03/PATH-04，消除命名空间与版本号误报。
 */
const CACHE_VERSION = 2;

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function cacheKey(ref: RepoRef): string {
  return `${PREFIX}v${CACHE_VERSION}:${ref.owner}/${ref.name}`;
}

export function loadCachedReport(ref: RepoRef): CachedScan | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(cacheKey(ref));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedScan;
    if (!parsed || typeof parsed.sha !== 'string' || !parsed.report) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedReport(ref: RepoRef, scan: CachedScan): void {
  const store = storage();
  if (!store) return;
  try {
    const trimmed: CachedScan = {
      ...scan,
      report: { ...scan.report, unchecked: scan.report.unchecked.slice(0, MAX_UNCHECKED) }
    };
    store.setItem(cacheKey(ref), JSON.stringify(trimmed));
  } catch {
    // 配额满或隐私模式：缓存失败不影响主流程
  }
}

export function clearCachedReport(ref: RepoRef): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(cacheKey(ref));
  } catch {
    // 忽略
  }
}
