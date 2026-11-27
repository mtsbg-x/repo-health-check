import type { Dimension, Report, Severity } from '../types';

const DIMENSION_LABEL: Record<Dimension, string> = {
  doc: '文档',
  deps: '依赖',
  scripts: '脚本',
  portability: '可移植性',
  security: '安全'
};

const SEVERITY_LABEL: Record<Severity, string> = {
  blocker: '阻断',
  warn: '警告',
  info: '提示'
};

const GRADE_LABEL: Record<Report['grade'], string> = {
  ready: '可以直接接入',
  minor: '小修可用',
  'needs-work': '需要整改',
  'high-risk': '高风险'
};

export function toMarkdown(report: Report): string {
  const counts = { blocker: 0, warn: 0, info: 0 };
  for (const finding of report.findings) counts[finding.severity] += 1;

  const lines: string[] = [
    `# ${report.repo.owner}/${report.repo.name} 接入体检`,
    '',
    `- 评分：**${report.total}/100**（${GRADE_LABEL[report.grade]}）`,
    `- commit：\`${report.commit}\``,
    `- 扫描时间：${new Date(report.scannedAt).toLocaleString('zh-CN')}`,
    `- 问题：${report.findings.length} 条（阻断 ${counts.blocker} / 警告 ${counts.warn} / 提示 ${counts.info}）`,
    ''
  ];

  lines.push('## 维度得分', '', '| 维度 | 得分 |', '| --- | --- |');
  for (const score of report.scores) {
    lines.push(`| ${DIMENSION_LABEL[score.dimension]} | ${score.score}/${score.max} |`);
  }

  if (report.unchecked.length > 0) {
    lines.push('', '## 未检查', '');
    for (const item of report.unchecked) lines.push(`- ${item}`);
  }

  lines.push('', '## 风险清单', '');
  if (report.findings.length === 0) lines.push('未发现问题。');

  for (const finding of report.findings) {
    lines.push(`### [${SEVERITY_LABEL[finding.severity]}] ${finding.id} ${finding.title}`);
    if (finding.file) lines.push(`- 文件：\`${finding.file}${finding.line ? `:${finding.line}` : ''}\``);
    if (finding.snippet) lines.push(`- 片段：\`${finding.snippet}\``);
    if (finding.fix) lines.push(`- 建议：${finding.fix}`);
    lines.push('');
  }

  return lines.join('\n');
}

export function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function reportBaseName(report: Report): string {
  return `${report.repo.owner}-${report.repo.name}-${report.commit.slice(0, 7)}`;
}
