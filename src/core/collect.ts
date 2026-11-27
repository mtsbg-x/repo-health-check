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

export function isTextPath(path: string): boolean {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return !BINARY_EXT.has(ext);
}

export function isIgnoredForScan(path: string): boolean {
  const base = path.split('/').pop() ?? path;
  return !isTextPath(path) || LOCK_FILES.has(base) || EXCLUDED_DIR.test(path);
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

export interface CollectOptions {
  token?: string;
}

export interface CollectResult {
  files: Map<string, RepoFile>;
  unchecked: string[];
}

export async function collectContent(
  ref: RepoRef,
  shaForPath: (path: string) => string,
  files: FileEntry[],
  options: CollectOptions = {}
): Promise<CollectResult> {
  const collected = new Map<string, RepoFile>();
  const unchecked: string[] = [];
  const queue = [...files];

  const worker = async (): Promise<void> => {
    for (;;) {
      const file = queue.shift();
      if (!file) return;

      if (file.size > CONTENT_LIMIT_BYTES) {
        collected.set(file.path, { path: file.path, content: null, skipped: 'too-large' });
        unchecked.push(`${file.path}（超过 512KB，未检查）`);
        continue;
      }

      try {
        const response = await fetch(
          `https://raw.githubusercontent.com/${ref.owner}/${ref.name}/${shaForPath(file.path)}/${file.path}`,
          options.token ? { headers: { authorization: `Bearer ${options.token}` } } : undefined
        );
        if (!response.ok) throw new Error(String(response.status));
        collected.set(file.path, { path: file.path, content: await response.text() });
      } catch {
        collected.set(file.path, { path: file.path, content: null, skipped: 'fetch-failed' });
        unchecked.push(`${file.path}（抓取失败，未检查）`);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker()));
  return { files: collected, unchecked };
}
