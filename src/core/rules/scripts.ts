import type { Finding } from '../../types';
import { allPaths, fileAt, hasContent, textOf } from './types';
import type { Rule, RuleContext } from './types';

const WINDOWS_SCRIPT = /\.(bat|cmd|ps1|vbs)$/i;
const CMD_BUILTIN = /\b(copy|xcopy|del|erase|type|mkdir|rmdir|move)\b/i;
const DP0 = /%~dp0/i;
const START_KEYS = ['start', 'dev', 'serve'];
const MAX_SCR03 = 3;

function basename(path: string): string {
  return path.split('/').pop() ?? path;
}

function windowsScripts(ctx: RuleContext): string[] {
  return allPaths(ctx).filter((path) => WINDOWS_SCRIPT.test(path));
}

function hasStartEntry(ctx: RuleContext): boolean {
  const pkgPath = allPaths(ctx).find((path) => basename(path) === 'package.json');
  if (!pkgPath) return false;

  const file = fileAt(ctx, pkgPath);
  if (!hasContent(file)) return true;

  try {
    const parsed = JSON.parse(textOf(file)) as { scripts?: Record<string, unknown> };
    const scripts = parsed.scripts ?? {};
    return START_KEYS.some((key) => typeof scripts[key] === 'string');
  } catch {
    return false;
  }
}

function snippetOf(line: string): string {
  return line.trim().slice(0, 160);
}

export const scriptRules: Rule[] = [
  {
    id: 'SCR-01',
    dimension: 'portability',
    run(ctx) {
      const kinds = new Set(windowsScripts(ctx).map((path) => path.split('.').pop()!.toLowerCase()));
      return [...kinds].map<Finding>((kind) => ({
        id: 'SCR-01',
        dimension: 'portability',
        severity: 'info',
        title: `存在 Windows 专用脚本（.${kind}）`,
        penalty: 2,
        fix: '提供跨平台入口（npm scripts / Makefile / 跨平台 CLI），Windows 脚本只作为补充'
      }));
    }
  },
  {
    id: 'SCR-02',
    dimension: 'scripts',
    run(ctx) {
      const scripts = windowsScripts(ctx);
      if (scripts.length === 0 || hasStartEntry(ctx)) return [];
      return [
        {
          id: 'SCR-02',
          dimension: 'scripts',
          severity: 'warn',
          title: '启动方式只依赖 Windows 脚本',
          file: scripts[0],
          penalty: 10,
          fix: '补一个跨平台启动入口（如 package.json 的 start 脚本），否则非 Windows 环境无法按文档启动'
        }
      ];
    }
  },
  {
    id: 'SCR-03',
    dimension: 'scripts',
    run(ctx) {
      const findings: Finding[] = [];
      for (const path of windowsScripts(ctx)) {
        if (findings.length >= MAX_SCR03) break;
        const file = fileAt(ctx, path);
        if (!hasContent(file)) continue;

        const lines = textOf(file).split('\n');
        const index = lines.findIndex((line) => CMD_BUILTIN.test(line) || DP0.test(line));
        if (index === -1) continue;

        findings.push({
          id: 'SCR-03',
          dimension: 'scripts',
          severity: 'warn',
          title: '脚本使用了 Windows 专有命令',
          file: path,
          line: index + 1,
          snippet: snippetOf(lines[index]),
          penalty: 5,
          fix: '改用跨平台命令（如 node 脚本），或在 README 中明确标注仅支持 Windows'
        });
      }
      return findings;
    }
  }
];

export { windowsScripts };
