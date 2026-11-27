import { useState } from 'react';
import type { EndpointCheck } from '../core/diagnose';
import { diagnose } from '../core/diagnose';
import { describeScanError } from '../core/errors';
import type { ScanPhase } from '../core/scan';
import { runScan } from '../core/scan';
import type { Report } from '../types';

const TOKEN_KEY = 'gh-token';
const EXAMPLES = ['vitejs/vite', 'facebook/react', 'expressjs/express'];

export interface HomeProps {
  onScanned: (report: Report) => void;
  bootError?: string;
}

export default function Home({ onScanned, bootError }: HomeProps) {
  const [repoUrl, setRepoUrl] = useState('');
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) ?? '');
  const [status, setStatus] = useState<{ phase: ScanPhase | 'idle'; message: string }>({ phase: 'idle', message: '' });
  const [error, setError] = useState(bootError ?? '');
  const [busy, setBusy] = useState(false);
  const [diag, setDiag] = useState<EndpointCheck[] | null>(null);
  const [diagBusy, setDiagBusy] = useState(false);

  const updateToken = (value: string) => {
    setToken(value);
    if (value) sessionStorage.setItem(TOKEN_KEY, value);
    else sessionStorage.removeItem(TOKEN_KEY);
  };

  const scan = async (input: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await runScan({
        repoUrl: input,
        token,
        onProgress: (phase, message) => setStatus({ phase, message })
      });
      onScanned(result);
    } catch (caught) {
      setError(describeScanError(caught));
      setStatus({ phase: 'idle', message: '' });
    } finally {
      setBusy(false);
    }
  };

  const runDiagnose = async () => {
    setDiagBusy(true);
    setDiag(null);
    try {
      setDiag(await diagnose(token || undefined));
    } finally {
      setDiagBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-3xl px-6 py-14">
      <h1 className="text-2xl font-semibold text-slate-900">Git 仓库接入体检</h1>
      <p className="mt-2 text-sm text-slate-500">
        输入一个 GitHub 仓库地址，检查它能不能顺利接入：文档、依赖、脚本、路径、密钥。
      </p>

      <form
        className="mt-8 flex flex-col gap-3 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          void scan(repoUrl);
        }}
      >
        <input
          value={repoUrl}
          onChange={(event) => setRepoUrl(event.target.value)}
          placeholder="https://github.com/owner/repo"
          className="flex-1 rounded-lg border border-slate-300 px-4 py-2.5 text-sm outline-none focus:border-slate-500"
          aria-label="GitHub 仓库地址"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? '扫描中…' : '开始体检'}
        </button>
      </form>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span>试试：</span>
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => {
              setRepoUrl(example);
              void scan(example);
            }}
            className="rounded border border-slate-200 px-2 py-1 hover:border-slate-400"
          >
            {example}
          </button>
        ))}
      </div>

      <details className="mt-5 text-sm text-slate-600">
        <summary className="cursor-pointer select-none">私有仓库或遇到限流？填 Token（只存在当前标签页）</summary>
        <input
          value={token}
          onChange={(event) => updateToken(event.target.value)}
          type="password"
          placeholder="ghp_..."
          className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-2 text-sm outline-none focus:border-slate-500"
        />
      </details>

      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
        <button
          type="button"
          onClick={() => void runDiagnose()}
          disabled={diagBusy}
          className="rounded border border-slate-200 px-2 py-1 text-slate-600 hover:border-slate-400 disabled:opacity-50"
        >
          {diagBusy ? '诊断中…' : '网络诊断'}
        </button>
        <span className="text-slate-400">扫描失败时点这里，看是哪个域名不通</span>
      </div>

      {diag && (
        <ul className="mt-3 space-y-1 rounded-lg border border-slate-200 px-3 py-2 text-xs">
          {diag.map((item) => (
            <li key={item.url} className="flex flex-wrap items-baseline gap-2">
              <span className={item.ok ? 'text-emerald-600' : 'text-red-600'}>{item.ok ? '通' : '断'}</span>
              <span className="text-slate-600">{item.label}</span>
              <span className="text-slate-400">
                {item.detail}（{item.ms}ms）
              </span>
            </li>
          ))}
        </ul>
      )}

      {status.message && (
        <p className="mt-6 text-sm text-slate-500" role="status">
          {status.message}
        </p>
      )}

      {error && (
        <div className="mt-6 whitespace-pre-line rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}
    </main>
  );
}
