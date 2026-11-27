import type { Dimension, FileEntry, Finding, RepoFile, RepoRef } from '../../types';

export interface RuleContext {
  ref: RepoRef;
  tree: FileEntry[];
  files: Map<string, RepoFile>;
}

export interface Rule {
  id: string;
  dimension: Dimension;
  run(ctx: RuleContext): Finding[];
}

export function textOf(file: RepoFile | undefined): string {
  return file?.content ?? '';
}

export function hasContent(file: RepoFile | undefined): boolean {
  return typeof file?.content === 'string';
}

export function allPaths(ctx: RuleContext): string[] {
  const paths = new Set(ctx.tree.map((entry) => entry.path));
  for (const path of ctx.files.keys()) paths.add(path);
  return [...paths];
}

export function findPath(ctx: RuleContext, test: (path: string) => boolean): string | undefined {
  return allPaths(ctx).find(test);
}

export function fileAt(ctx: RuleContext, path: string): RepoFile | undefined {
  return ctx.files.get(path);
}
