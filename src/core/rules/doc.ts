import type { Finding } from '../../types';
import { isCodePath } from '../collect';
import { allPaths, fileAt, hasContent, textOf } from './types';
import type { Rule, RuleContext } from './types';

const README_PATTERN = /^(docs\/)?(README|readme)(\.md|\.markdown)?$/;
const LICENSE_PATTERN = /^(LICENSE|LICENSE\.md|LICENSE\.txt)$/i;
const INSTALL_WORDS = /install|setup|getting started/i;
const RUN_WORDS = /run|start|usage|quick ?start/i;
const ENV_USAGE = /process\.env\.|os\.environ/;

function finding(partial: Omit<Finding, 'dimension'>): Finding {
  return { dimension: 'doc', ...partial };
}

function readmePath(ctx: RuleContext): string | undefined {
  return allPaths(ctx).find((path) => README_PATTERN.test(path));
}

export const docRules: Rule[] = [
  {
    id: 'DOC-01',
    dimension: 'doc',
    run(ctx) {
      if (readmePath(ctx)) return [];
      return [
        finding({
          id: 'DOC-01',
          severity: 'blocker',
          title: '缺少 README',
          penalty: 12,
          fix: '在根目录添加 README，至少写清安装步骤与运行方式'
        })
      ];
    }
  },
  {
    id: 'DOC-02',
    dimension: 'doc',
    run(ctx) {
      const path = readmePath(ctx);
      if (!path) return [];
      const file = fileAt(ctx, path);
      if (!hasContent(file)) return [];

      const text = textOf(file);
      const tooShort = text.length < 500;
      const missingKeywords = !INSTALL_WORDS.test(text) || !RUN_WORDS.test(text);
      if (!tooShort && !missingKeywords) return [];

      return [
        finding({
          id: 'DOC-02',
          severity: 'warn',
          title: tooShort ? `README 内容偏薄（${text.length} 字符）` : 'README 缺少安装或运行说明',
          file: path,
          penalty: tooShort ? 6 : 3,
          fix: '补充安装依赖、启动命令与典型用法，让新人不必读源码就能跑起来'
        })
      ];
    }
  },
  {
    id: 'DOC-03',
    dimension: 'doc',
    run(ctx) {
      if (allPaths(ctx).some((path) => LICENSE_PATTERN.test(path))) return [];
      return [
        finding({
          id: 'DOC-03',
          severity: 'warn',
          title: '缺少 LICENSE',
          penalty: 4,
          fix: '添加 LICENSE 文件，明确代码的使用与分发条款'
        })
      ];
    }
  },
  {
    id: 'DOC-04',
    dimension: 'doc',
    run(ctx) {
      const hasExample = allPaths(ctx).some(
        (path) => path === '.env.example' || path === '.env.sample' || path.endsWith('/.env.example')
      );
      if (hasExample) return [];

      const user = [...ctx.files.values()].find(
        (file) => isCodePath(file.path) && hasContent(file) && ENV_USAGE.test(textOf(file))
      );
      if (!user) return [];

      return [
        finding({
          id: 'DOC-04',
          severity: 'warn',
          title: '使用了环境变量但没有示例文件',
          file: user.path,
          penalty: 2,
          fix: '提供 .env.example 列出所需变量，且不要包含真实值'
        })
      ];
    }
  }
];
