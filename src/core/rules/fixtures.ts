import type { FileEntry, RepoFile } from '../../types';
import type { RuleContext } from './types';

export interface CtxInput {
  files: Record<string, string>;
  tree?: string[];
}

export function makeCtx(input: CtxInput): RuleContext {
  const files = new Map<string, RepoFile>();
  for (const [path, content] of Object.entries(input.files)) {
    files.set(path, { path, content });
  }

  const paths = input.tree ?? Object.keys(input.files);
  const tree: FileEntry[] = paths.map((path) => ({
    path,
    size: files.get(path)?.content?.length ?? 0,
    sha: `sha-${path}`
  }));

  return { ref: { owner: 'demo', name: 'demo' }, tree, files };
}
