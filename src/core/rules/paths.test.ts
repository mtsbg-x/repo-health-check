import { describe, expect, it } from 'vitest';
import { makeCtx } from './fixtures';
import { pathRules } from './paths';

const run = (files: Record<string, string>) =>
  pathRules.flatMap((rule) => rule.run(makeCtx({ files })));

describe('硬编码路径规则', () => {
  it('盘符路径报 PATH-01 并带行号', () => {
    const found = run({ 'src/a.ts': String.raw`const p = 'C:\data\x';` });
    const hit = found.find((item) => item.id === 'PATH-01');
    expect(hit?.line).toBe(1);
    expect(hit?.file).toBe('src/a.ts');
  });

  it('/Users/ 路径报 PATH-02', () => {
    const found = run({ 'a.py': 'open("/Users/bob/x")' });
    expect(found.some((item) => item.id === 'PATH-02')).toBe(true);
  });

  it('localhost 地址报 PATH-04 但不扣分', () => {
    const found = run({ 'config.ts': 'const base = "http://localhost:3000";' });
    const hit = found.find((item) => item.id === 'PATH-04');
    expect(hit?.penalty).toBe(0);
  });

  it('node_modules 与 lock 文件不参与扫描', () => {
    const found = run({
      'node_modules/a/index.js': String.raw`x = 'C:\a'`,
      'package-lock.json': String.raw`{"p":"C:\b"}`
    });
    expect(found).toHaveLength(0);
  });

  it('同一文件多行命中只报一次', () => {
    const found = run({
      'a.ts': [String.raw`const a = 'C:\one';`, String.raw`const b = 'D:\two';`].join('\n')
    });
    expect(found.filter((item) => item.id === 'PATH-01')).toHaveLength(1);
  });

  it('文档里的示例路径不算硬编码（回归）', () => {
    const found = run({
      'docs/guide/troubleshooting.md': String.raw`Error: Cannot find module 'C:\foo\bar\vite.js'`,
      'README.md': 'open("/Users/bob/x")'
    });
    expect(found).toHaveLength(0);
  });

  it('gitignore 里的 /root/dir 不算用户目录（回归）', () => {
    const found = run({ '.gitignore': '!**/glob-import/root/dir/node_modules' });
    expect(found).toHaveLength(0);
  });

  it('JSON 里的反斜杠命名空间不算路径拼接（回归）', () => {
    const found = run({ 'composer.json': '{"autoload":{"psr-4":{"Jenssegers\\\\Agent\\\\":"src/"}}}' });
    expect(found.some((item) => item.id === 'PATH-03')).toBe(false);
  });

  it('User-Agent 里的版本号不算硬编码 IP（回归）', () => {
    const found = run({
      'tests/AgentTest.php': 'const ua = "Mozilla/5.0 (BlackBerry; U; BlackBerry 9900; en) Version/7.1.1";'
    });
    expect(found.some((item) => item.id === 'PATH-04')).toBe(false);
  });
});
