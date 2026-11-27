import type { Report } from '../types';

const GRADE_LABEL: Record<Report['grade'], string> = {
  ready: '可以直接接入',
  minor: '小修可用',
  'needs-work': '需要整改',
  'high-risk': '高风险'
};

export function ReportSummary({ report }: { report: Report }) {
  const counts = { blocker: 0, warn: 0, info: 0 };
  for (const finding of report.findings) counts[finding.severity] += 1;

  return (
    <p className="text-sm text-slate-500">
      {report.findings.length} 条问题 · 阻断 {counts.blocker} / 警告 {counts.warn} / 提示 {counts.info} · {GRADE_LABEL[report.grade]}
    </p>
  );
}
