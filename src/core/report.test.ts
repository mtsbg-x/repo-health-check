import { describe, expect, it } from 'vitest';
import type { Finding, RepoMeta } from '../types';
import { buildReport } from './report';

const repo: RepoMeta = {
  owner: 'demo',
  name: 'demo',
  defaultBranch: 'main',
  sizeKb: 10,
  license: 'MIT',
  archived: false
};

const finding = (id: string, severity: Finding['severity'], dimension: Finding['dimension']): Finding => ({
  id,
  severity,
  dimension,
  title: id,
  penalty: 0
});

describe('报告组装', () => {
  it('finding 按严重级排序，blocker 在最前', () => {
    const report = buildReport({
      repo,
      commit: 'abc123',
      findings: [
        finding('INFO', 'info', 'portability'),
        finding('BLOCK', 'blocker', 'security'),
        finding('WARN', 'warn', 'doc')
      ],
      truncated: false,
      unchecked: []
    });
    expect(report.findings.map((item) => item.id)).toEqual(['BLOCK', 'WARN', 'INFO']);
  });

  it('scannedAt 是 ISO 时间，commit 原样保留', () => {
    const report = buildReport({ repo, commit: 'abc123', findings: [], truncated: true, unchecked: ['a.ts（抓取失败）'] });
    expect(Number.isNaN(Date.parse(report.scannedAt))).toBe(false);
    expect(report.commit).toBe('abc123');
    expect(report.truncated).toBe(true);
    expect(report.unchecked).toHaveLength(1);
  });
});
