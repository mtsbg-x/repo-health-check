import { describe, expect, it } from 'vitest';
import type { Finding } from '../types';
import { gradeFor, scoreFindings } from './score';

const finding = (partial: Partial<Finding> & Pick<Finding, 'dimension' | 'penalty'>): Finding => ({
  id: 'X-01',
  severity: 'warn',
  title: 't',
  ...partial
});

describe('评分模型', () => {
  it('无 finding 时满分 100 且 ready', () => {
    const result = scoreFindings([]);
    expect(result.total).toBe(100);
    expect(result.grade).toBe('ready');
  });

  it('同一维度扣分不会超过该维度满分', () => {
    const findings = Array.from({ length: 20 }, () => finding({ dimension: 'security', penalty: 15 }));
    const result = scoreFindings(findings);
    expect(result.scores.find((item) => item.dimension === 'security')?.score).toBe(0);
  });

  it('等级边界：90 ready / 89 minor / 74 needs-work / 59 high-risk', () => {
    expect(gradeFor(90)).toBe('ready');
    expect(gradeFor(89)).toBe('minor');
    expect(gradeFor(74)).toBe('needs-work');
    expect(gradeFor(59)).toBe('high-risk');
  });

  it('info 且 penalty 0 不扣分', () => {
    const result = scoreFindings([finding({ dimension: 'portability', severity: 'info', penalty: 0 })]);
    expect(result.total).toBe(100);
  });

  it('维度分总和等于总分（四舍五入）', () => {
    const result = scoreFindings([
      finding({ dimension: 'doc', penalty: 12 }),
      finding({ dimension: 'deps', penalty: 8 }),
      finding({ dimension: 'security', penalty: 15 })
    ]);
    const sum = result.scores.reduce((acc, item) => acc + item.score, 0);
    expect(result.total).toBe(Math.round(sum));
    expect(result.scores.find((item) => item.dimension === 'doc')?.score).toBe(8);
  });
});
