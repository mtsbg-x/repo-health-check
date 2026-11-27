import type { Finding, Report } from '../types';
import { loadCachedReport, saveCachedReport } from './cache';
import { collectContent, selectFiles } from './collect';
import { GitHubClient, parseRepoUrl } from './github';
import { buildReport } from './report';
import { allRules } from './rules';

export type ScanPhase = 'resolving' | 'tree' | 'content' | 'rules' | 'done';

export interface ScanOptions {
  repoUrl: string;
  token?: string;
  force?: boolean;
  onProgress?: (phase: ScanPhase, message: string) => void;
}

export const FILE_LIMIT = 300;

export async function runScan(options: ScanOptions): Promise<Report> {
  const { repoUrl, token, onProgress } = options;

  const parsed = parseRepoUrl(repoUrl);
  if (!parsed.ok) throw new Error(parsed.reason);

  const client = new GitHubClient(token || undefined);

  onProgress?.('resolving', '正在读取仓库信息…');
  const meta = await client.getRepo(parsed.ref);
  const cached = options.force ? null : loadCachedReport(parsed.ref);

  onProgress?.('tree', '正在读取文件树…');
  const [treeResult, headSha] = await Promise.all([
    client.getTree(parsed.ref, meta.defaultBranch),
    client.getHeadCommit(parsed.ref, meta.defaultBranch)
  ]);

  if (cached && cached.sha === headSha) {
    onProgress?.('done', 'commit 未变，复用上次结果');
    return {
      ...cached.report,
      cacheNote: `commit ${headSha.slice(0, 7)} 与上次扫描相同，直接复用 ${
        new Date(cached.savedAt).toLocaleString('zh-CN')
      } 的结果（想强制重扫请点「重新扫描」）`
    };
  }

  let cacheNote: string | undefined;
  if (cached) {
    try {
      const { aheadBy } = await client.getCompare(parsed.ref, cached.sha, headSha);
      cacheNote = `距上次扫描新增 ${aheadBy} 个 commit（${cached.sha.slice(0, 7)} → ${headSha.slice(0, 7)}）`;
    } catch {
      cacheNote = '与上次扫描的 commit 无法比较（可能发生过 force push），已重新全量扫描';
    }
  }

  const selected = selectFiles(treeResult.tree, FILE_LIMIT);
  onProgress?.('content', `正在抓取文件内容（${selected.length} 个）…`);
  const { files, unchecked, source, fetched, probeErrors } = await collectContent(
    parsed.ref,
    headSha,
    selected,
    { token }
  );

  if (selected.length > 0 && fetched === 0) {
    throw new Error(
      [
        '无法读取仓库文件内容，三个内容源都失败了：',
        ...probeErrors,
        '',
        '排查建议：1) 点页面上的「网络诊断」看哪个域名不通；2) 填入 GitHub Token 走 Contents API；3) 若在受限网络，试试换网络或代理。'
      ].join('\n')
    );
  }

  if (source === 'contents') {
    unchecked.push('内容源回退到 GitHub Contents API，会消耗接口配额');
  }

  onProgress?.('rules', '正在运行规则…');
  const failed: string[] = [];
  const findings: Finding[] = allRules.flatMap((rule) => {
    try {
      return rule.run({ ref: parsed.ref, tree: treeResult.tree, files });
    } catch {
      failed.push(`规则 ${rule.id} 执行失败`);
      return [];
    }
  });

  onProgress?.('done', '完成');
  const report = buildReport({
    repo: meta,
    commit: headSha,
    findings,
    truncated: treeResult.truncated,
    unchecked: [...unchecked, ...failed]
  });

  saveCachedReport(parsed.ref, { sha: headSha, savedAt: report.scannedAt, report });
  return { ...report, cacheNote };
}
