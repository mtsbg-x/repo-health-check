import { describe, expect, it } from 'vitest';
import type { Report } from '../types';
import { reportBaseName, toMarkdown } from './export';

const report: Report = {
  repo: {
    owner: 'demo',
    name: 'showcase',
    defaultBranch: 'main',
    sizeKb: 42,
    license: 'MIT',
    archived: false
  },
  commit: 'abcdef1234567890',
  scannedAt: '2026-11-27T05:50:43.544Z',
  truncated: false,
  findings: [
    {
      id: 'SEC-01',
      dimension: 'security',
      severity: 'blocker',
      title: '发现疑似云端密钥',
      file: 'src/config.ts',
      line: 12,
      snippet: 'const k = "sk-a…2345"',
      fix: '吊销并改用环境变量',
      penalty: 15
    }
  ],
  scores: [
    { dimension: 'doc', max: 20, score: 20, checked: 0, total: 0 },
    { dimension: 'deps', max: 25, score: 25, checked: 0, total: 0 },
    { dimension: 'scripts', max: 20, score: 20, checked: 0, total: 0 },
    { dimension: 'portability', max: 20, score: 20, checked: 0, total: 0 },
    { dimension: 'security', max: 15, score: 0, checked: 1, total: 1 }
  ],
  total: 85,
  grade: 'minor',
  unchecked: ['big.bin（超过 512KB，未检查）']
};

describe('Markdown 导出', () => {
  it('包含仓库、评分、commit 与维度表', () => {
    const md = toMarkdown(report);
    expect(md).toContain('# demo/showcase 接入体检');
    expect(md).toContain('**85/100**');
    expect(md).toContain('`abcdef1234567890`');
    expect(md).toContain('| 安全 | 0/15 |');
  });

  it('包含风险条目、文件位置与脱敏片段', () => {
    const md = toMarkdown(report);
    expect(md).toContain('[阻断] SEC-01');
    expect(md).toContain('`src/config.ts:12`');
    expect(md).toContain('sk-a…2345');
    expect(md).toContain('吊销并改用环境变量');
  });

  it('包含未检查项', () => {
    expect(toMarkdown(report)).toContain('big.bin（超过 512KB，未检查）');
  });

  it('导出文件名包含仓库与短 commit', () => {
    expect(reportBaseName(report)).toBe('demo-showcase-abcdef1');
  });
});
