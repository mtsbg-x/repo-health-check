import { useState } from 'react';
import { DimensionBars } from '../components/DimensionBars';
import { FindingList } from '../components/FindingList';
import { ReportSummary } from '../components/ReportSummary';
import { ScoreGauge } from '../components/ScoreGauge';
import { downloadFile, reportBaseName, toMarkdown } from '../core/export';
import type { Report } from '../types';

export interface ReportPageProps {
  report: Report;
  notice?: string;
  onBack: () => void;
  onRescan?: () => void;
}

export default function Report({ report, notice, onBack, onRescan }: ReportPageProps) {
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="text-sm text-slate-500 hover:text-slate-900">
          ← 换一个仓库
        </button>
        <div className="flex flex-wrap gap-2 text-xs">
          {onRescan && (
            <button type="button" onClick={onRescan} className="rounded border border-slate-200 px-3 py-1.5 text-slate-600 hover:border-slate-400">
              重新扫描
            </button>
          )}
          <button type="button" onClick={() => void copyLink()} className="rounded border border-slate-200 px-3 py-1.5 text-slate-600 hover:border-slate-400">
            {copied ? '已复制' : '复制分享链接'}
          </button>
          <button
            type="button"
            onClick={() => downloadFile(`${reportBaseName(report)}.md`, toMarkdown(report), 'text/markdown')}
            className="rounded border border-slate-200 px-3 py-1.5 text-slate-600 hover:border-slate-400"
          >
            导出 Markdown
          </button>
          <button
            type="button"
            onClick={() => downloadFile(`${reportBaseName(report)}.json`, JSON.stringify(report, null, 2), 'application/json')}
            className="rounded border border-slate-200 px-3 py-1.5 text-slate-600 hover:border-slate-400"
          >
            导出 JSON
          </button>
        </div>
      </div>

      <header className="mt-6">
        <h1 className="text-xl font-semibold text-slate-900">
          {report.repo.owner}/{report.repo.name}
        </h1>
        <p className="mt-1 font-mono text-xs text-slate-400">
          {report.commit.slice(0, 7)} · {new Date(report.scannedAt).toLocaleString('zh-CN')} · 分支 {report.repo.defaultBranch}
          {report.repo.license ? ` · ${report.repo.license}` : ''}
        </p>
      </header>

      {notice && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{notice}</p>
      )}

      {report.cacheNote && (
        <p className="mt-4 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">{report.cacheNote}</p>
      )}

      <section className="mt-6 rounded-xl border border-slate-200 p-5">
        <ScoreGauge total={report.total} grade={report.grade} />
        <ReportSummary report={report} />
        <DimensionBars scores={report.scores} />
      </section>

      {report.unchecked.length > 0 && (
        <details className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <summary className="cursor-pointer select-none">
            {report.unchecked.length} 项未检查（不计入扣分，但说明报告不完整）
          </summary>
          <ul className="mt-2 space-y-1 text-xs">
            {report.unchecked.slice(0, 50).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          {report.unchecked.length > 50 && <p className="mt-1 text-xs">仅显示前 50 条。</p>}
        </details>
      )}

      <FindingList findings={report.findings} />
    </main>
  );
}
