import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { FileEntry, RepoFile } from '../../types';
import { allRules } from './index';
import type { RuleContext } from './types';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../examples/leaky-repo');

const SAMPLE_FILES = [
  'README.md',
  'package.json',
  'run.bat',
  'src/app.js',
  '.env'
];

function loadContext(): RuleContext {
  const files = new Map<string, RepoFile>();
  const tree: FileEntry[] = [];

  for (const path of SAMPLE_FILES) {
    const content = readFileSync(resolve(root, path), 'utf8');
    files.set(path, { path, content });
    tree.push({ path, size: content.length, sha: `sha-${path}` });
  }

  return { ref: { owner: 'demo', name: 'leaky-repo' }, tree, files };
}

describe('样例仓库端到端', () => {
  const findings = allRules.flatMap((rule) => rule.run(loadContext()));
  const ids = new Set(findings.map((finding) => finding.id));

  it('发现文档与依赖问题', () => {
    expect(ids.has('DOC-02')).toBe(true);
    expect(ids.has('DEP-02')).toBe(true);
    expect(ids.has('DEP-03')).toBe(true);
    expect(ids.has('DEP-04')).toBe(true);
  });

  it('发现 Windows 脚本问题', () => {
    expect(ids.has('SCR-01')).toBe(true);
    expect(ids.has('SCR-02')).toBe(true);
    expect(ids.has('SCR-03')).toBe(true);
  });

  it('发现硬编码路径', () => {
    expect(ids.has('PATH-01')).toBe(true);
    expect(ids.has('PATH-02')).toBe(true);
  });

  it('发现密钥与 .env 入库', () => {
    expect(ids.has('SEC-01')).toBe(true);
    expect(ids.has('SEC-04')).toBe(true);
  });

  it('密钥片段在输出里必须脱敏', () => {
    const secret = findings.find((finding) => finding.id === 'SEC-01');
    expect(secret?.snippet).not.toContain('sk-demo1234567890abcdefghijklmn');
    expect(secret?.snippet).toContain('sk-d');
  });

  it('样例里不应出现阻断级以外的误判：阻断只来自密钥类', () => {
    const blockers = findings.filter((finding) => finding.severity === 'blocker');
    expect(blockers.every((finding) => finding.id.startsWith('SEC-'))).toBe(true);
  });
});
