import { describe, expect, it } from 'vitest';
import { depsRules } from './deps';
import { makeCtx } from './fixtures';

const run = (files: Record<string, string>) =>
  depsRules.flatMap((rule) => rule.run(makeCtx({ files })));

describe('依赖规则', () => {
  it('无任何依赖清单报 DEP-01 blocker', () => {
    const found = run({ 'README.md': 'x' });
    expect(found.some((item) => item.id === 'DEP-01' && item.severity === 'blocker')).toBe(true);
  });

  it('有 package.json 但无锁文件报 DEP-02', () => {
    const found = run({ 'package.json': '{"dependencies":{"react":"^19"}}' });
    const hit = found.find((item) => item.id === 'DEP-02');
    expect(hit?.file).toBe('package.json');
  });

  it('有锁文件时不报 DEP-02', () => {
    const found = run({ 'package.json': '{}', 'package-lock.json': '{}' });
    expect(found.some((item) => item.id === 'DEP-02')).toBe(false);
  });

  it('通配版本报 DEP-03，最多两条', () => {
    const pkg = JSON.stringify({ dependencies: { a: '*', b: 'latest', c: '*' } });
    const found = run({ 'package.json': pkg, 'package-lock.json': '{}' });
    expect(found.filter((item) => item.id === 'DEP-03')).toHaveLength(2);
  });

  it('postinstall 报 DEP-04', () => {
    const pkg = JSON.stringify({ scripts: { postinstall: 'node x.js' } });
    const found = run({ 'package.json': pkg, 'package-lock.json': '{}' });
    expect(found.some((item) => item.id === 'DEP-04')).toBe(true);
  });

  it('package.json 非法 JSON 时不抛错也不误报 DEP-03', () => {
    const found = run({ 'package.json': '{ broken', 'package-lock.json': '{}' });
    expect(found.some((item) => item.id === 'DEP-03')).toBe(false);
  });

  it('python 项目用 requirements.txt 视为有清单', () => {
    const found = run({ 'requirements.txt': 'flask==3.0.0' });
    expect(found.some((item) => item.id === 'DEP-01')).toBe(false);
  });
});
