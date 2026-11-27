import type { ParseResult } from '../types';

const GITHUB_HOSTS = new Set(['github.com', 'www.github.com']);
const SHORT_FORM = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const NAME_PART = /^[A-Za-z0-9_.-]+$/;

function validate(owner: string, name: string): ParseResult {
  const cleanName = name.replace(/\.git$/i, '');
  if (!owner || !cleanName) return { ok: false, reason: '地址里缺少 owner/repo，格式应为 github.com/owner/repo' };
  if (!NAME_PART.test(owner) || !NAME_PART.test(cleanName)) {
    return { ok: false, reason: '仓库地址包含非法字符，只支持字母、数字、-、_、.' };
  }
  return { ok: true, ref: { owner, name: cleanName } };
}

export function parseRepoUrl(input: string): ParseResult {
  const raw = input.trim();
  if (!raw) return { ok: false, reason: '请输入 GitHub 仓库地址' };

  if (SHORT_FORM.test(raw)) {
    const [owner, name] = raw.split('/');
    return validate(owner, name);
  }

  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { ok: false, reason: '无法解析这个地址，请检查是否完整' };
  }

  if (!GITHUB_HOSTS.has(url.hostname.toLowerCase())) {
    return { ok: false, reason: '目前只支持 github.com 的公开仓库' };
  }

  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 2) {
    return { ok: false, reason: '地址里缺少仓库名，格式应为 github.com/owner/repo' };
  }

  return validate(parts[0], parts[1]);
}
