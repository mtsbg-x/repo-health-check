import type { Report, RepoMeta, Severity, Finding } from '../types';
import { scoreFindings } from './score';

const SEVERITY_ORDER: Record<Severity, number> = { blocker: 0, warn: 1, info: 2 };
const DIMENSION_ORDER = ['doc', 'deps', 'scripts', 'portability', 'security'] as const;

export interface BuildReportInput {
  repo: RepoMeta;
  commit: string;
  findings: Finding[];
  truncated: boolean;
  unchecked: string[];
}

export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort((a, b) => {
    const bySeverity = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (bySeverity !== 0) return bySeverity;
    return DIMENSION_ORDER.indexOf(a.dimension) - DIMENSION_ORDER.indexOf(b.dimension);
  });
}

export function buildReport(input: BuildReportInput): Report {
  const { scores, total, grade } = scoreFindings(input.findings);
  return {
    repo: input.repo,
    commit: input.commit,
    scannedAt: new Date().toISOString(),
    truncated: input.truncated,
    findings: sortFindings(input.findings),
    scores,
    total,
    grade,
    unchecked: input.unchecked
  };
}
