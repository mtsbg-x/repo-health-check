const targets = [
  'https://api.github.com/repos/vitejs/vite',
  'https://raw.githubusercontent.com/vitejs/vite/main/README.md',
  'https://cdn.jsdelivr.net/gh/vitejs/vite@main/README.md',
  'https://fastly.jsdelivr.net/gh/vitejs/vite@main/README.md',
  'https://raw.gitmirror.com/vitejs/vite/main/README.md',
  'https://github.com/vitejs/vite/raw/main/README.md'
];

for (const url of targets) {
  const started = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal, redirect: 'follow' });
    clearTimeout(timer);
    const text = await res.text();
    console.log(`${res.status} ${Date.now() - started}ms len=${text.length} ${url}`);
  } catch (error) {
    console.log(`ERR ${Date.now() - started}ms ${error.name}: ${error.message} ${url}`);
  }
}
