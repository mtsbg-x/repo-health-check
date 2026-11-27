import type { Finding } from '../../types';
import { isCodePath, isDocumentationPath, isIgnoredForScan } from '../collect';
import { hasContent, textOf } from './types';
import type { Rule, RuleContext } from './types';

const DRIVE_PATH = /(^|[^A-Za-z])[A-Za-z]:[\\/]/;
const HOME_PATH = /(['"`\s(]\/Users\/[^/\s]+|['"`\s(]\/home\/[^/\s]+|^\/root\/)/;
const BACKSLASH_PAIR = /\\\\/;
const STRING_CONCAT = /\+|\bjoin\(/;
const LOCAL_ENDPOINT = /\blocalhost:\d{2,5}\b|https?:\/\/\d{1,3}(\.\d{1,3}){3}/;

interface LineHit {
  path: string;
  line: number;
  text: string;
}

function scanLines(ctx: RuleContext, test: (line: string) => boolean, cap: number): LineHit[] {
  const hits: LineHit[] = [];
  for (const [path, file] of ctx.files) {
    if (hits.length >= cap) break;
    if (isIgnoredForScan(path) || isDocumentationPath(path) || !hasContent(file)) continue;

    const lines = textOf(file).split('\n');
    for (let index = 0; index < lines.length; index += 1) {
      if (test(lines[index])) {
        hits.push({ path, line: index + 1, text: lines[index].trim().slice(0, 160) });
        break;
      }
    }
  }
  return hits;
}

function scanCodeLines(ctx: RuleContext, test: (line: string) => boolean, cap: number): LineHit[] {
  const hits: LineHit[] = [];
  for (const [path, file] of ctx.files) {
    if (hits.length >= cap) break;
    if (!isCodePath(path) || !hasContent(file)) continue;

    const lines = textOf(file).split('\n');
    for (let index = 0; index < lines.length; index += 1) {
      if (test(lines[index])) {
        hits.push({ path, line: index + 1, text: lines[index].trim().slice(0, 160) });
        break;
      }
    }
  }
  return hits;
}

function toFindings(
  hits: LineHit[],
  id: string,
  severity: Finding['severity'],
  title: string,
  penalty: number,
  fix: string
): Finding[] {
  return hits.map((hit) => ({
    id,
    dimension: 'portability',
    severity,
    title,
    file: hit.path,
    line: hit.line,
    snippet: hit.text,
    penalty,
    fix
  }));
}

export const pathRules: Rule[] = [
  {
    id: 'PATH-01',
    dimension: 'portability',
    run(ctx) {
      const hits = scanLines(ctx, (line) => DRIVE_PATH.test(line), 4);
      return toFindings(hits, 'PATH-01', 'warn', '发现盘符绝对路径', 3, '改为相对路径或使用 path.join(process.cwd(), …)');
    }
  },
  {
    id: 'PATH-02',
    dimension: 'portability',
    run(ctx) {
      const hits = scanLines(ctx, (line) => HOME_PATH.test(line), 4);
      return toFindings(
        hits,
        'PATH-02',
        'warn',
        '发现本机用户目录绝对路径',
        3,
        '改用 os.homedir() 或环境变量，避免绑定某台机器'
      );
    }
  },
  {
    id: 'PATH-03',
    dimension: 'portability',
    run(ctx) {
      const hits = scanCodeLines(ctx, (line) => BACKSLASH_PAIR.test(line) && STRING_CONCAT.test(line), 3);
      return toFindings(hits, 'PATH-03', 'info', '用反斜杠拼接路径', 1, '改用 path.join / path.posix，避免平台差异');
    }
  },
  {
    id: 'PATH-04',
    dimension: 'portability',
    run(ctx) {
      const hits = scanLines(ctx, (line) => LOCAL_ENDPOINT.test(line), 2);
      return toFindings(hits, 'PATH-04', 'info', '硬编码本地地址或 IP', 0, '把服务地址改为配置项，默认值写进示例配置');
    }
  }
];
