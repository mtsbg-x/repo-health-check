export interface EndpointCheck {
  label: string;
  url: string;
  ok: boolean;
  status?: number;
  detail?: string;
  ms: number;
}

const TIMEOUT_MS = 8000;

async function check(label: string, url: string): Promise<EndpointCheck> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    const text = await response.text();
    return {
      label,
      url,
      ok: response.ok,
      status: response.status,
      detail: response.ok ? `返回 ${text.length} 字节` : `HTTP ${response.status}`,
      ms: Date.now() - started
    };
  } catch (error) {
    return {
      label,
      url,
      ok: false,
      detail: error instanceof Error ? `${error.name}: ${error.message}` : '未知错误',
      ms: Date.now() - started
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function diagnose(token?: string): Promise<EndpointCheck[]> {
  const auth = token ? { authorization: `Bearer ${token}` } : undefined;

  const apiCheck = async (): Promise<EndpointCheck> => {
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch('https://api.github.com/rate_limit', { headers: auth, signal: controller.signal });
      const body = (await response.json()) as { resources?: { core?: { remaining: number } } };
      const remaining = body.resources?.core?.remaining;
      return {
        label: 'api.github.com（接口与配额）',
        url: 'https://api.github.com/rate_limit',
        ok: response.ok,
        status: response.status,
        detail: response.ok ? `剩余配额 ${remaining ?? '未知'}` : `HTTP ${response.status}`,
        ms: Date.now() - started
      };
    } catch (error) {
      return {
        label: 'api.github.com（接口与配额）',
        url: 'https://api.github.com/rate_limit',
        ok: false,
        detail: error instanceof Error ? `${error.name}: ${error.message}` : '未知错误',
        ms: Date.now() - started
      };
    } finally {
      clearTimeout(timer);
    }
  };

  const results = await Promise.all([
    apiCheck(),
    check('raw.githubusercontent.com', 'https://raw.githubusercontent.com/vitejs/vite/main/README.md'),
    check('cdn.jsdelivr.net', 'https://cdn.jsdelivr.net/gh/vitejs/vite@main/README.md'),
    check('github.com（网页）', 'https://github.com/vitejs/vite')
  ]);

  return results;
}
