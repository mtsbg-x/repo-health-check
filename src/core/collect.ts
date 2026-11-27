import type { FileEntry, RepoFile, RepoRef } from '../types';

export const MANIFESTS = new Set([
  'package.json',
  'requirements.txt',
  'pyproject.toml',
  'go.mod',
  'Cargo.toml',
  'Gemfile',
  'composer.json'
]);

export const LOCK_FILES = new Set([
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'poetry.lock',
  'Cargo.lock',
  'go.sum',
  'Gemfile.lock'
]);

const BINARY_EXT = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'pdf', 'zip', 'gz', 'tgz',
  'woff', 'woff2', 'ttf', 'otf', 'mp4', 'mp3', 'wasm', 'exe', 'dll'
]);

const EXCLUDED_DIR = /^(node_modules|dist|build|out|vendor|\.git)\//;

const CONTENT_LIMIT_BYTES = 512 * 1024;
const CONCURRENCY = 6;
const REQUEST_TIMEOUT_MS = 15_000;
const CONTENTS_MAX_WITHOUT_TOKEN = 50;

export function isTextPath(path: string): boolean {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return !BINARY_EXT.has(ext);
}

export function isIgnoredForScan(path: string): boolean {
  const base = path.split('/').pop() ?? path;
  return !isTextPath(path) || LOCK_FILES.has(base) || EXCLUDED_DIR.test(path);
}

const DOC_PATH = /\.(md|mdx|markdown|rst|txt)$/i;
const DOC_DIR = /(^|\/)(docs?|documentation)\//i;
const CODE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|rb|php|java|cs|kt|swift|sh|bash|ps1|bat|cmd)$/i;

export function isDocumentationPath(path: string): boolean {
  return DOC_PATH.test(path) || DOC_DIR.test(path) || path.startsWith('.github/');
}

export function isCodePath(path: string): boolean {
  return CODE_EXT.test(path) && !isDocumentationPath(path);
}

interface Priority {
  score: number;
  test: (path: string) => boolean;
}

const PRIORITY: Priority[] = [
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
    .filter((file) => isTextPath(file.path) && !LOCK_FILES.has(file.path) && !EXCLUDED_DIR.test(file.path))
    .map((file) => ({ file, score: PRIORITY.find((item) => item.test(file.path))!.score }))
    .sort((a, b) => b.score - a.score || a.file.path.localeCompare(b.file.path))
    .slice(0, limit)
    .map((item) => item.file);
}

export type ContentSource = 'raw' | 'jsdelivr' | 'contents';

const SOURCE_ORDER: ContentSource[] = ['raw', 'jsdelivr', 'contents'];

const SOURCE_LABEL: Record<ContentSource, string> = {
  raw: 'raw.githubusercontent.com',
  jsdelivr: 'cdn.jsdelivr.net',
  contents: 'GitHub Contents API'
};

function sourceUrl(source: ContentSource, ref: RepoRef, commit: string, path: string): string {
  if (source === 'raw') return `https://raw.githubusercontent.com/${ref.owner}/${ref.name}/${commit}/${path}`;
  if (source === 'jsdelivr') return `https://cdn.jsdelivr.net/gh/${ref.owner}/${ref.name}@${commit}/${path}`;
  return `https://api.github.com/repos/${ref.owner}/${ref.name}/contents/${path}?ref=${commit}`;
}

async function fetchText(url: string, token?: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = {};
    if (url.startsWith('https://api.github.com')) headers.accept = 'application/vnd.github.raw';
    if (token) headers.authorization = `Bearer ${token}`;
    const response = await fetch(url, { headers, signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

export interface CollectOptions {
  token?: string;
}

export interface CollectResult {
  files: Map<string, RepoFile>;
  unchecked: string[];
  source?: ContentSource;
  fetched: number;
  probeErrors: string[];
}

export async function collectContent(
  ref: RepoRef,
  commit: string,
  files: FileEntry[],
  options: CollectOptions = {}
): Promise<CollectResult> {
  const collected = new Map<string, RepoFile>();
  const unchecked: string[] = [];
  const candidates = files.filter((file) => file.size <= CONTENT_LIMIT_BYTES);

  for (const file of files) {
    if (file.size > CONTENT_LIMIT_BYTES) {
      collected.set(file.path, { path: file.path, content: null, skipped: 'too-large' });
      unchecked.push(`${file.path}（超过 512KB，未检查）`);
    }
  }

  if (candidates.length === 0) return { files: collected, unchecked, fetched: 0, probeErrors: [] };

  let source: ContentSource | null = null;
  let probe: { file: FileEntry; text: string } | null = null;
  const probeErrors: string[] = [];

  for (const candidate of SOURCE_ORDER) {
    const url = sourceUrl(candidate, ref, commit, candidates[0].path);
    try {
      const text = await fetchText(url, options.token);
      source = candidate;
      probe = { file: candidates[0], text };
      break;
    } catch (error) {
      const reason = error instanceof Error ? error.message : '未知错误';
      probeErrors.push(`${SOURCE_LABEL[candidate]} → ${reason}`);
    }
  }

  if (!source || !probe) {
    for (const file of candidates) {
      collected.set(file.path, { path: file.path, content: null, skipped: 'fetch-failed' });
      unchecked.push(`${file.path}（抓取失败：三个内容源都不可达）`);
    }
    return { files: collected, unchecked, fetched: 0, probeErrors };
  }

  collected.set(probe.file.path, { path: probe.file.path, content: probe.text });
  let fetched = 1;

  const queue = candidates.slice(1);
  if (source === 'contents' && !options.token) {
    while (queue.length > CONTENTS_MAX_WITHOUT_TOKEN) {
      const dropped = queue.pop()!;
      unchecked.push(`${dropped.path}（未检查：Contents API 无 Token 时最多读 ${CONTENTS_MAX_WITHOUT_TOKEN} 个文件）`);
    }
  }

  const worker = async (): Promise<void> => {
    for (;;) {
      const file = queue.shift();
      if (!file) return;
      try {
        const text = await fetchText(sourceUrl(source, ref, commit, file.path), options.token);
        collected.set(file.path, { path: file.path, content: text });
        fetched += 1;
      } catch (error) {
        const reason = error instanceof Error ? error.message : '未知错误';
        collected.set(file.path, { path: file.path, content: null, skipped: 'fetch-failed' });
        unchecked.push(`${file.path}（抓取失败：${reason}）`);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker()));
  return { files: collected, unchecked, source, fetched, probeErrors };
}

export const CONTENT_SOURCE_LABEL = SOURCE_LABEL;
