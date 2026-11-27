import type { Finding } from '../../types';
import { LOCK_FILES, MANIFESTS } from '../collect';
import { allPaths, fileAt, hasContent, textOf } from './types';
import type { Rule, RuleContext } from './types';

const UNREPRODUCIBLE = new Set(['*', 'latest', '>=0']);
const INSTALL_SCRIPTS = ['preinstall', 'postinstall', 'prepare'];

function basename(path: string): string {
  return path.split('/').pop() ?? path;
}

function finding(partial: Omit<Finding, 'dimension'>): Finding {
  return { dimension: 'deps', ...partial };
}

function manifestPath(ctx: RuleContext): string | undefined {
  return allPaths(ctx).find((path) => MANIFESTS.has(basename(path)));
}

function lockPath(ctx: RuleContext): string | undefined {
  return allPaths(ctx).find((path) => LOCK_FILES.has(basename(path)));
}

function parsePackageJson(ctx: RuleContext): Record<string, unknown> | null {
  const file = fileAt(ctx, 'package.json');
  if (!file || !hasContent(file)) return null;
  try {
    const parsed: unknown = JSON.parse(textOf(file));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const depsRules: Rule[] = [
  {
    id: 'DEP-01',
    dimension: 'deps',
    run(ctx) {
      const path = manifestPath(ctx);
      if (path) return [];
      return [
        finding({
          id: 'DEP-01',
          severity: 'blocker',
          title: '没有依赖清单',
          penalty: 10,
          fix: '添加 package.json / requirements.txt / go.mod 等清单，声明运行所需依赖'
        })
      ];
    }
  },
  {
    id: 'DEP-02',
    dimension: 'deps',
    run(ctx) {
      const manifest = manifestPath(ctx);
      if (!manifest || lockPath(ctx)) return [];
      return [
        finding({
          id: 'DEP-02',
          severity: 'warn',
          title: '有依赖清单但没有锁文件',
          file: manifest,
          penalty: 8,
          fix: '提交 package-lock.json / pnpm-lock.yaml / poetry.lock 等，保证依赖可复现'
        })
      ];
    }
  },
  {
    id: 'DEP-03',
    dimension: 'deps',
    run(ctx) {
      const pkg = parsePackageJson(ctx);
      if (!pkg) return [];

      const findings: Finding[] = [];
      for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
        const deps = pkg[field];
        if (!deps || typeof deps !== 'object') continue;
        for (const [name, version] of Object.entries(deps as Record<string, unknown>)) {
          if (typeof version !== 'string' || !UNREPRODUCIBLE.has(version)) continue;
          if (findings.length >= 2) break;
          findings.push(
            finding({
              id: 'DEP-03',
              severity: 'warn',
              title: `依赖版本不可复现：${name}@${version}`,
              file: 'package.json',
              penalty: 4,
              fix: '把通配版本改为具体版本或 semver 范围，并提交锁文件'
            })
          );
        }
      }
      return findings;
    }
  },
  {
    id: 'DEP-04',
    dimension: 'deps',
    run(ctx) {
      const pkg = parsePackageJson(ctx);
      if (!pkg) return [];
      const scripts = pkg.scripts;
      if (!scripts || typeof scripts !== 'object') return [];

      const hits = INSTALL_SCRIPTS.filter((name) => {
        const value = (scripts as Record<string, unknown>)[name];
        return typeof value === 'string' && value.trim().length > 0;
      }).slice(0, 2);

      return hits.map((name) =>
        finding({
          id: 'DEP-04',
          severity: 'warn',
          title: `存在安装期执行脚本：${name}`,
          file: 'package.json',
          penalty: 3,
          fix: '确认该脚本必要且可审计；安装期执行任意命令会带来供应链风险'
        })
      );
    }
  }
];
