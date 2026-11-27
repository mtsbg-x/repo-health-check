import { describe, expect, it } from 'vitest';
import { makeCtx } from './fixtures';
import { scriptRules } from './scripts';

const run = (files: Record<string, string>) =>
  scriptRules.flatMap((rule) => rule.run(makeCtx({ files })));

describe('Windows 脚本规则', () => {
  it('存在 .bat 报 SCR-01 且归入可移植性维度', () => {
    const found = run({ 'run.bat': '@echo off' });
    const hit = found.find((item) => item.id === 'SCR-01');
    expect(hit?.dimension).toBe('portability');
    expect(hit?.severity).toBe('info');
  });

  it('只有 Windows 脚本、没有启动入口时报 SCR-02', () => {
    const found = run({ 'start.bat': 'node app.js' });
    expect(found.some((item) => item.id === 'SCR-02' && item.severity === 'warn')).toBe(true);
  });

  it('package.json 有 start 脚本时不报 SCR-02', () => {
    const found = run({
      'start.bat': 'node app.js',
      'package.json': JSON.stringify({ scripts: { start: 'node app.js' } })
    });
    expect(found.some((item) => item.id === 'SCR-02')).toBe(false);
  });

  it('脚本含 cmd 专有命令报 SCR-03 并带行号', () => {
    const found = run({ 'copy.bat': '@echo off\ncopy a.txt b.txt' });
    const hit = found.find((item) => item.id === 'SCR-03');
    expect(hit?.severity).toBe('warn');
    expect(hit?.line).toBe(2);
  });

  it('最多报 3 条 SCR-03', () => {
    const files = Object.fromEntries(
      Array.from({ length: 5 }, (_, index) => [`s${index}.bat`, 'copy a b'])
    );
    expect(run(files).filter((item) => item.id === 'SCR-03')).toHaveLength(3);
  });
});
