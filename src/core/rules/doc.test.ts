import { describe, expect, it } from 'vitest';
import { docRules } from './doc';
import { makeCtx } from './fixtures';

const run = (files: Record<string, string>) =>
  docRules.flatMap((rule) => rule.run(makeCtx({ files })));

const completeReadme =
  '# Demo\n\n## Install\n\nnpm install\n\n## Usage\n\nnpm start\n' + 'x'.repeat(600);

describe('文档规则', () => {
  it('没有 README 报 DOC-01 blocker', () => {
    const found = run({ 'package.json': '{}' });
    expect(found.some((item) => item.id === 'DOC-01' && item.severity === 'blocker')).toBe(true);
  });

  it('README 过短报 DOC-02', () => {
    const found = run({ 'README.md': '# x', 'package.json': '{}' });
    expect(found.some((item) => item.id === 'DOC-02')).toBe(true);
  });

  it('完整 README + LICENSE 不报 DOC-01/02/03', () => {
    const found = run({ 'README.md': completeReadme, LICENSE: 'MIT', 'package.json': '{}' });
    expect(found.some((item) => ['DOC-01', 'DOC-02', 'DOC-03'].includes(item.id))).toBe(false);
  });

  it('引用环境变量但无 .env.example 报 DOC-04，并指向证据文件', () => {
    const found = run({
      'README.md': completeReadme,
      LICENSE: 'MIT',
      'index.ts': 'const url = process.env.API_URL;'
    });
    const hit = found.find((item) => item.id === 'DOC-04');
    expect(hit?.file).toBe('index.ts');
  });

  it('存在 .env.example 时不报 DOC-04', () => {
    const found = run({
      'README.md': completeReadme,
      LICENSE: 'MIT',
      'index.ts': 'const url = process.env.API_URL;',
      '.env.example': 'API_URL='
    });
    expect(found.some((item) => item.id === 'DOC-04')).toBe(false);
  });

  it('docs/README.md 也算有 README', () => {
    const found = run({ 'docs/README.md': completeReadme, LICENSE: 'MIT' });
    expect(found.some((item) => item.id === 'DOC-01')).toBe(false);
  });
});
