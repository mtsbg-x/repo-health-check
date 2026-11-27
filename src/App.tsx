import { useEffect, useState } from 'react';
import { describeScanError } from './core/errors';
import { runScan } from './core/scan';
import type { Report as ReportType } from './types';
import Home from './pages/Home';
import Report from './pages/Report';

export default function App() {
  const [report, setReport] = useState<ReportType | null>(null);
  const [booting, setBooting] = useState(false);
  const [bootError, setBootError] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const repo = params.get('repo');
    if (!repo) return;
    const ref = params.get('ref');

    setBooting(true);
    runScan({ repoUrl: repo })
      .then((result) => {
        setReport(result);
        if (ref && ref !== result.commit) {
          setBootError(`链接指向的 commit ${ref.slice(0, 7)} 已不是最新，当前展示 ${result.commit.slice(0, 7)}`);
        }
      })
      .catch((error: unknown) => setBootError(describeScanError(error)))
      .finally(() => setBooting(false));
  }, []);

  const showReport = (result: ReportType) => {
    const url = new URL(window.location.href);
    url.searchParams.set('repo', `${result.repo.owner}/${result.repo.name}`);
    url.searchParams.set('ref', result.commit);
    window.history.replaceState({}, '', url);
    setBootError('');
    setReport(result);
  };

  const rescan = () => {
    if (!report || booting) return;
    const target = `${report.repo.owner}/${report.repo.name}`;
    setBooting(true);
    runScan({ repoUrl: target, force: true })
      .then((result) => {
        setBootError('');
        setReport(result);
      })
      .catch((error: unknown) => setBootError(describeScanError(error)))
      .finally(() => setBooting(false));
  };

  const goHome = () => {
    const url = new URL(window.location.href);
    url.search = '';
    window.history.replaceState({}, '', url);
    setBootError('');
    setReport(null);
  };

  if (booting) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-24 text-center text-sm text-slate-500">
        正在读取分享链接中的仓库…
      </main>
    );
  }

  if (report) return <Report report={report} notice={bootError} onBack={goHome} onRescan={rescan} />;

  return <Home onScanned={showReport} bootError={bootError} />;
}
