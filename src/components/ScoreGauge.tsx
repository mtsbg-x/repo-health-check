import type { Report } from '../types';

const RADIUS = 54;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const GRADE_TEXT: Record<Report['grade'], string> = {
  ready: '可以直接接入',
  minor: '小修可用',
  'needs-work': '需要整改',
  'high-risk': '高风险'
};

const GRADE_COLOR: Record<Report['grade'], string> = {
  ready: '#059669',
  minor: '#d97706',
  'needs-work': '#ea580c',
  'high-risk': '#dc2626'
};

export function ScoreGauge({ total, grade }: { total: number; grade: Report['grade'] }) {
  const offset = CIRCUMFERENCE * (1 - total / 100);

  return (
    <div className="flex items-center gap-4">
      <svg width="132" height="132" viewBox="0 0 132 132" role="img" aria-label={`评分 ${total} 分`}>
        <circle cx="66" cy="66" r={RADIUS} fill="none" stroke="#e2e8f0" strokeWidth="12" />
        <circle
          cx="66"
          cy="66"
          r={RADIUS}
          fill="none"
          stroke={GRADE_COLOR[grade]}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={offset}
          transform="rotate(-90 66 66)"
        />
        <text x="66" y="64" textAnchor="middle" className="fill-slate-900" style={{ fontSize: 30, fontWeight: 600 }}>
          {total}
        </text>
        <text x="66" y="86" textAnchor="middle" className="fill-slate-400" style={{ fontSize: 12 }}>
          / 100
        </text>
      </svg>
      <div>
        <div className="text-lg font-semibold" style={{ color: GRADE_COLOR[grade] }}>
          {GRADE_TEXT[grade]}
        </div>
        <div className="mt-1 text-xs text-slate-500">接入就绪度评分</div>
      </div>
    </div>
  );
}
