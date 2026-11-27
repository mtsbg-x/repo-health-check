import type { Dimension, DimensionScore } from '../types';

const LABEL: Record<Dimension, string> = {
  doc: '文档',
  deps: '依赖',
  scripts: '脚本',
  portability: '可移植性',
  security: '安全'
};

const BAR_COLOR: Record<Dimension, string> = {
  doc: 'bg-sky-500',
  deps: 'bg-violet-500',
  scripts: 'bg-emerald-500',
  portability: 'bg-amber-500',
  security: 'bg-rose-500'
};

export function DimensionBars({ scores }: { scores: DimensionScore[] }) {
  return (
    <ul className="mt-6 space-y-3">
      {scores.map((score) => {
        const ratio = score.max === 0 ? 0 : score.score / score.max;
        return (
          <li key={score.dimension} className="text-sm">
            <div className="flex items-baseline justify-between text-slate-600">
              <span>
                {LABEL[score.dimension]}
                <span className="ml-2 text-xs text-slate-400">{score.checked > 0 ? `${score.checked} 条问题` : '无问题'}</span>
              </span>
              <span className="tabular-nums text-slate-500">
                {score.score}/{score.max}
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full ${BAR_COLOR[score.dimension]}`} style={{ width: `${Math.round(ratio * 100)}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
