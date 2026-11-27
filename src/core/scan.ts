import type { Finding, Report } from '../types';
import { collectContent, selectFiles } from './collect';
import { GitHubClient, parseRepoUrl } from './github';
import { buildReport } from './report';
import { allRules } from './rules';

export type ScanPhase = 'resolving' | 'tree' | 'content' | 'rules' | 'done';

export interface ScanOptions {
  repoUrl: string;
  token?: string;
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

  onProgress?.('tree', '正在读取文件树…');
  const [treeResult, headSha] = await Promise.all([
    client.getTree(parsed.ref, meta.defaultBranch),
    client.getHeadCommit(parsed.ref, meta.defaultBranch)
  ]);

  const selected = selectFiles(treeResult.tree, FILE_LIMIT);
  onProgress?.('content', `正在抓取文件内容（${selected.length} 个）…`);
  const { files, unchecked, source, fetched } = await collectContent(
    parsed.ref,
    (path) => selected.find((entry) => entry.path === path)?.sha ?? '',
    selected,
    { token }
  );

  if (selected.length > 0 && fetched === 0) {
    throw new Error(
      '无法读取仓库文件内容：raw.githubusercontent.com、cdn.jsdelivr.net 与 GitHub Contents API 都不可达。请检查网络，或填写 Token 后重试。'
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
  return buildReport({
    repo: meta,
    commit: headSha,
    findings,
    truncated: treeResult.truncated,
    unchecked: [...unchecked, ...failed]
  });
}
