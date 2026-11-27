import { GitHubError } from './github';

export function describeScanError(error: unknown): string {
  if (error instanceof GitHubError) {
    if (error.kind === 'rate-limit' && error.resetAt) {
      const time = new Date(error.resetAt).toLocaleTimeString('zh-CN', { hour12: false });
      return `${error.message}（配额将在 ${time} 重置）`;
    }
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return '未知错误，请重试';
}
