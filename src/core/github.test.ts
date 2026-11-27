import { describe, expect, it } from 'vitest';
import { parseRepoUrl } from './github';

describe('parseRepoUrl', () => {
  it('解析完整 https 地址', () => {
    expect(parseRepoUrl('https://github.com/facebook/react')).toEqual({
      ok: true,
      ref: { owner: 'facebook', name: 'react' }
    });
  });

  it('解析无协议地址', () => {
    expect(parseRepoUrl('github.com/facebook/react')).toEqual({
      ok: true,
      ref: { owner: 'facebook', name: 'react' }
    });
  });

  it('解析 owner/repo 简写', () => {
    expect(parseRepoUrl('facebook/react')).toEqual({
      ok: true,
      ref: { owner: 'facebook', name: 'react' }
    });
  });

  it('去掉 .git 后缀', () => {
    expect(parseRepoUrl('https://github.com/facebook/react.git')).toEqual({
      ok: true,
      ref: { owner: 'facebook', name: 'react' }
    });
  });

  it('忽略子路径（tree/main/...）', () => {
    expect(parseRepoUrl('https://github.com/facebook/react/tree/main/packages')).toEqual({
      ok: true,
      ref: { owner: 'facebook', name: 'react' }
    });
  });

  it('拒绝非 GitHub 域名', () => {
    const result = parseRepoUrl('https://gitlab.com/a/b');
    expect(result.ok).toBe(false);
  });

  it('拒绝空输入', () => {
    expect(parseRepoUrl('   ').ok).toBe(false);
  });

  it('拒绝只有 owner 的地址', () => {
    expect(parseRepoUrl('https://github.com/facebook').ok).toBe(false);
  });
});
