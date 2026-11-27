export type Severity = 'blocker' | 'warn' | 'info';

export type Dimension = 'doc' | 'deps' | 'scripts' | 'portability' | 'security';

export interface RepoRef {
  owner: string;
  name: string;
}

export type ParseResult = { ok: true; ref: RepoRef } | { ok: false; reason: string };

export interface FileEntry {
  path: string;
  size: number;
  sha: string;
}

export interface RepoFile {
  path: string;
  content: string | null;
  skipped?: 'binary' | 'too-large' | 'fetch-failed';
}

export interface Finding {
  id: string;
  dimension: Dimension;
  severity: Severity;
  title: string;
  file?: string;
  line?: number;
  snippet?: string;
  fix?: string;
  penalty: number;
}

export interface DimensionScore {
  dimension: Dimension;
  max: number;
  score: number;
  checked: number;
  total: number;
}

export interface RepoMeta {
  owner: string;
  name: string;
  defaultBranch: string;
  sizeKb: number;
  license: string | null;
  archived: boolean;
}

export interface Report {
  repo: RepoMeta;
  commit: string;
  scannedAt: string;
  truncated: boolean;
  findings: Finding[];
  scores: DimensionScore[];
  total: number;
  grade: 'ready' | 'minor' | 'needs-work' | 'high-risk';
  unchecked: string[];
  cacheNote?: string;
}
