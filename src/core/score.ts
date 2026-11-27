import type { Dimension, DimensionScore, Finding, Report } from '../types';

const MAX: Record<Dimension, number> = {
  doc: 20,
  deps: 25,
  scripts: 20,
  portability: 20,
  security: 15
};

export const DIMENSIONS = Object.keys(MAX) as Dimension[];

export function gradeFor(total: number): Report['grade'] {
  if (total >= 90) return 'ready';
  if (total >= 75) return 'minor';
  if (total >= 60) return 'needs-work';
  return 'high-risk';
}

export interface ScoreResult {
  scores: DimensionScore[];
  total: number;
  grade: Report['grade'];
}

export function scoreFindings(findings: Finding[]): ScoreResult {
  const scores = DIMENSIONS.map<DimensionScore>((dimension) => {
    const own = findings.filter((item) => item.dimension === dimension);
    const penalty = own.reduce((sum, item) => sum + item.penalty, 0);
    return {
      dimension,
      max: MAX[dimension],
      score: Math.max(0, MAX[dimension] - penalty),
      checked: own.length,
      total: own.length
    };
  });

  const total = Math.round(scores.reduce((sum, item) => sum + item.score, 0));
  return { scores, total, grade: gradeFor(total) };
}
