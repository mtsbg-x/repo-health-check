import { describe, expect, it } from 'vitest';
import { makeCtx } from './fixtures';
import { secretRules } from './secrets';

const run = (files: Record<string, string>) =>
  secretRules.flatMap((rule) => rule.run(makeCtx({ files })));

const REAL_KEY = 'sk-abcdefghijklmnopqrstuvwxyz012345';

describe('密钥与敏感信息规则', () => {
  it('sk- 密钥报 SEC-01 blocker', () => {
    const found = run({ 'a.ts': `const k = "${REAL_KEY}";` });
    const hit = found.find((item) => item.id === 'SEC-01');
    expect(hit?.severity).toBe('blocker');
    expect(hit?.penalty).toBe(15);
  });

  it('占位符降级为 SEC-06 且不扣分', () => {
    const found = run({ 'a.ts': 'const k = "sk-your-key-here";' });
    const hit = found.find((item) => item.id === 'SEC-06');
    expect(hit?.penalty).toBe(0);
    expect(found.some((item) => item.id === 'SEC-01')).toBe(false);
  });

  it('.env 入库报 SEC-04 blocker', () => {
    const found = run({ '.env': 'API_KEY=abc' });
    expect(found.some((item) => item.id === 'SEC-04' && item.severity === 'blocker')).toBe(true);
  });

  it('.env.example 不算泄露', () => {
    const found = run({ '.env.example': 'API_KEY=' });
    expect(found.some((item) => item.id === 'SEC-04')).toBe(false);
  });

  it('私钥报 SEC-02', () => {
    const found = run({ 'id_rsa': '-----BEGIN RSA PRIVATE KEY-----' });
    expect(found.some((item) => item.id === 'SEC-02')).toBe(true);
  });

  it('证据片段必须脱敏', () => {
    const found = run({ 'a.ts': `const k = "${REAL_KEY}";` });
    const hit = found.find((item) => item.id === 'SEC-01')!;
    expect(hit.snippet).not.toContain(REAL_KEY);
    expect(hit.snippet).toContain('sk-a');
  });

  it('注释行里的密钥降一级', () => {
    const found = run({ 'a.ts': `// const k = "${REAL_KEY}";` });
    expect(found.find((item) => item.id === 'SEC-01')?.severity).toBe('warn');
  });

  it('密码字面量报 SEC-05，占位符不报', () => {
    expect(run({ 'a.py': 'password = "hunter2"' }).some((item) => item.id === 'SEC-05')).toBe(true);
    expect(run({ 'a.py': 'password = "your-password"' }).some((item) => item.id === 'SEC-05')).toBe(false);
  });

  it('每个规则最多报 3 条', () => {
    const files = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`f${i}.ts`, `const k = "${REAL_KEY}"`]));
    expect(run(files).filter((item) => item.id === 'SEC-01')).toHaveLength(3);
  });
});
