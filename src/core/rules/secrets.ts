import type { Finding, Severity } from '../../types';
import { isIgnoredForScan } from '../collect';
import { maskSecret } from '../format';
import { hasContent, textOf } from './types';
import type { Rule, RuleContext } from './types';

const KEY_PATTERN =
  /(sk-[A-Za-z0-9_-]{8,}|AKIA[0-9A-Z]{16}|AKID[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,})/;
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const BEARER = /Bearer\s+[A-Za-z0-9._~+/=-]{20,}/;
const ASSIGNMENT = /\b(password|passwd|secret|token|api[_-]?key)\b\s*[:=]\s*['"]([^'"]{4,})['"]/i;
const PLACEHOLDER = /your|example|xxx|placeholder|changeme|dummy|sample|\*\*\*|</i;
const COMMENT_LINE = /^\s*(\/\/|#|<!--|\*)/;

const MAX_PER_RULE = 3;
const MAX_SNIPPET = 160;

const DOWNGRADE: Record<Severity, Severity> = { blocker: 'warn', warn: 'info', info: 'info' };

function isPlaceholder(value: string): boolean {
  return PLACEHOLDER.test(value);
}

function snippetWithMaskedSecret(line: string, secret: string): string {
  return line.trim().replace(secret, maskSecret(secret)).slice(0, MAX_SNIPPET);
}

interface ScanHit {
  path: string;
  line: number;
  text: string;
}

function scan(ctx: RuleContext, test: (line: string) => RegExpExecArray | null, cap = MAX_PER_RULE): Array<ScanHit & { match: RegExpExecArray }> {
  const hits: Array<ScanHit & { match: RegExpExecArray }> = [];
  for (const [path, file] of ctx.files) {
    if (hits.length >= cap) break;
    if (isIgnoredForScan(path) || !hasContent(file)) continue;

    const lines = textOf(file).split('\n');
    for (let index = 0; index < lines.length; index += 1) {
      const match = test(lines[index]);
      if (match) {
        hits.push({ path, line: index + 1, text: lines[index], match });
        break;
      }
    }
  }
  return hits;
}

function withSeverity(base: Severity, line: string): Severity {
  return COMMENT_LINE.test(line) ? DOWNGRADE[base] : base;
}

export const secretRules: Rule[] = [
  {
    id: 'SEC-01',
    dimension: 'security',
    run(ctx) {
      const findings: Finding[] = [];
      for (const hit of scan(ctx, (line) => {
        const match = KEY_PATTERN.exec(line);
        return match && !isPlaceholder(match[1]) ? match : null;
      })) {
        findings.push({
          id: 'SEC-01',
          dimension: 'security',
          severity: withSeverity('blocker', hit.text),
          title: '发现疑似云端密钥',
          file: hit.path,
          line: hit.line,
          snippet: snippetWithMaskedSecret(hit.text, hit.match[1]),
          penalty: 15,
          fix: '立刻吊销该密钥并改用环境变量；同时检查 git 历史，仅删除文件不足以清除泄露'
        });
      }
      return findings;
    }
  },
  {
    id: 'SEC-02',
    dimension: 'security',
    run(ctx) {
      return scan(ctx, (line) => PRIVATE_KEY.exec(line)).map<Finding>((hit) => ({
        id: 'SEC-02',
        dimension: 'security',
        severity: withSeverity('blocker', hit.text),
        title: '发现私钥文件内容',
        file: hit.path,
        line: hit.line,
        snippet: '-----BEGIN … PRIVATE KEY-----',
        penalty: 12,
        fix: '移除私钥并轮换；私钥绝不能进入仓库，即使是测试用'
      }));
    }
  },
  {
    id: 'SEC-03',
    dimension: 'security',
    run(ctx) {
      const findings: Finding[] = [];
      for (const hit of scan(ctx, (line) => {
        const match = BEARER.exec(line);
        return match && !isPlaceholder(match[0]) ? match : null;
      })) {
        findings.push({
          id: 'SEC-03',
          dimension: 'security',
          severity: withSeverity('warn', hit.text),
          title: '发现 Bearer Token',
          file: hit.path,
          line: hit.line,
          snippet: snippetWithMaskedSecret(hit.text, hit.match[0]),
          penalty: 4,
          fix: '改为从环境变量读取，并在文档中说明需要哪些权限'
        });
      }
      return findings;
    }
  },
  {
    id: 'SEC-04',
    dimension: 'security',
    run(ctx) {
      const envFiles = [...ctx.files.keys()].filter(
        (path) => /^\.env$/.test(path) || (/^\.env\./.test(path) && !/\.(example|sample|template)$/.test(path))
      );
      return envFiles.slice(0, MAX_PER_RULE).map<Finding>((path) => ({
        id: 'SEC-04',
        dimension: 'security',
        severity: 'blocker',
        title: '仓库提交了真实环境文件',
        file: path,
        penalty: 10,
        fix: '删除该文件、加入 .gitignore，并检查其中的值是否需要轮换'
      }));
    }
  },
  {
    id: 'SEC-05',
    dimension: 'security',
    run(ctx) {
      const findings: Finding[] = [];
      for (const hit of scan(ctx, (line) => {
        const match = ASSIGNMENT.exec(line);
        return match && !isPlaceholder(match[2]) ? match : null;
      })) {
        findings.push({
          id: 'SEC-05',
          dimension: 'security',
          severity: withSeverity('warn', hit.text),
          title: '发现硬编码的密码或令牌',
          file: hit.path,
          line: hit.line,
          snippet: snippetWithMaskedSecret(hit.text, hit.match[2]),
          penalty: 4,
          fix: '改为环境变量或密钥管理服务，示例值用占位符'
        });
      }
      return findings;
    }
  },
  {
    id: 'SEC-06',
    dimension: 'security',
    run(ctx) {
      const findings: Finding[] = [];
      for (const hit of scan(ctx, (line) => {
        const match = KEY_PATTERN.exec(line);
        return match && isPlaceholder(match[1]) ? match : null;
      })) {
        findings.push({
          id: 'SEC-06',
          dimension: 'security',
          severity: 'info',
          title: '疑似占位密钥（仅供确认）',
          file: hit.path,
          line: hit.line,
          snippet: snippetWithMaskedSecret(hit.text, hit.match[1]),
          penalty: 0,
          fix: '确认这是示例值而不是真实密钥；真实密钥会被任何人拿去使用'
        });
      }
      return findings;
    }
  }
];
