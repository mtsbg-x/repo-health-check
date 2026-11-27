import { useMemo, useState } from 'react';
import type { Finding, Severity } from '../types';

const SEVERITY_LABEL: Record<Severity, string> = {
  blocker: '阻断',
  warn: '警告',
  info: '提示'
};

const SEVERITY_STYLE: Record<Severity, string> = {
  blocker: 'bg-red-100 text-red-700',
  warn: 'bg-amber-100 text-amber-700',
  info: 'bg-slate-100 text-slate-600'
};

const FILTERS: Array<{ key: 'all' | Severity; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'blocker', label: '阻断' },
  { key: 'warn', label: '警告' },
  { key: 'info', label: '提示' }
];

export function FindingList({ findings }: { findings: Finding[] }) {
  const [filter, setFilter] = useState<'all' | Severity>('all');

  const counts = useMemo(() => {
    const base: Record<'all' | Severity, number> = { all: findings.length, blocker: 0, warn: 0, info: 0 };
    for (const finding of findings) base[finding.severity] += 1;
    return base;
  }, [findings]);

  const visible = filter === 'all' ? findings : findings.filter((finding) => finding.severity === filter);

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-2 text-base font-semibold text-slate-900">风险清单</h2>
        {FILTERS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setFilter(item.key)}
            className={`rounded-full border px-3 py-1 text-xs ${
              filter === item.key
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 text-slate-600 hover:border-slate-400'
            }`}
          >
            {item.label} {counts[item.key]}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {findings.length === 0 ? '没有发现问题。' : '这个筛选下没有问题。'}
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {visible.map((finding, index) => (
            <li key={`${finding.id}-${finding.file ?? ''}-${finding.line ?? ''}-${index}`} className="rounded-lg border border-slate-200 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded px-2 py-0.5 text-xs ${SEVERITY_STYLE[finding.severity]}`}>
                  {SEVERITY_LABEL[finding.severity]}
                </span>
                <span className="font-mono text-xs text-slate-400">{finding.id}</span>
                <span className="text-sm font-medium text-slate-800">{finding.title}</span>
                {finding.penalty > 0 && <span className="text-xs text-slate-400">-{finding.penalty}</span>}
              </div>

              {finding.file && (
                <p className="mt-2 font-mono text-xs text-slate-500">
                  {finding.file}
                  {finding.line ? `:${finding.line}` : ''}
                </p>
              )}

              {finding.snippet && (
                <pre className="mt-2 overflow-x-auto rounded bg-slate-50 px-3 py-2 text-xs text-slate-700">{finding.snippet}</pre>
              )}

              {finding.fix && <p className="mt-2 text-xs text-slate-500">建议：{finding.fix}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
