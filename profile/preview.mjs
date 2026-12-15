import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const PORT = 4173;

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>GitHub Profile Cards Preview</title>
  <style>
    :root { --bg: #ffffff; --canvas: #f6f8fa; --border: #d0d7de; --fg: #1f2328; }
    body.dark { --bg: #0d1117; --canvas: #161b22; --border: #30363d; --fg: #e6edf3; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: var(--canvas); color: var(--fg); }
    header { position: sticky; top: 0; z-index: 10; display: flex; justify-content: space-between; align-items: center; padding: 12px 24px; background: var(--bg); border-bottom: 1px solid var(--border); }
    button { padding: 8px 14px; border-radius: 8px; border: 1px solid var(--border); background: var(--canvas); color: var(--fg); font-weight: 600; cursor: pointer; }
    .readme-box { max-width: 896px; margin: 28px auto; padding: 32px; background: var(--bg); border: 1px solid var(--border); border-radius: 12px; }
    .row { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; margin: 12px 0; }
    img { display: block; height: auto; }
    .w-100 { width: 100%; margin: 12px 0; }
    .w-49 { width: 49%; }
    .w-23 { width: 23.5%; }
  </style>
</head>
<body>
  <header>
    <strong>GitHub README Preview (896px container)</strong>
    <button id="toggle">Switch to Dark Mode</button>
  </header>
  <main class="readme-box" id="app"></main>
  <script>
    let mode = 'light';
    const app = document.getElementById('app');
    const btn = document.getElementById('toggle');

    function render() {
      app.innerHTML = \`
        <img class="w-100" src="/profile/cards/header-\${mode}.svg" />
        <img class="w-100" src="/profile/cards/about-\${mode}.svg" />
        <img class="w-100" src="/profile/cards/stack-\${mode}.svg" />
        <div class="row">
          <img class="w-49" src="/profile/cards/stats-\${mode}.svg" />
          <img class="w-49" src="/profile/cards/languages-\${mode}.svg" />
        </div>
        <img class="w-100" src="/profile/cards/streak-\${mode}.svg" />
        <img class="w-100" src="/profile/cards/projects-heading-\${mode}.svg" />
        <div class="row">
          <img class="w-49" src="/profile/cards/project-1-\${mode}.svg" />
          <img class="w-49" src="/profile/cards/project-2-\${mode}.svg" />
        </div>
        <div class="row">
          <img class="w-49" src="/profile/cards/project-3-\${mode}.svg" />
          <img class="w-49" src="/profile/cards/project-4-\${mode}.svg" />
        </div>
        <div class="row">
          <img class="w-23" src="/profile/cards/link-1-\${mode}.svg" />
          <img class="w-23" src="/profile/cards/link-2-\${mode}.svg" />
          <img class="w-23" src="/profile/cards/link-3-\${mode}.svg" />
          <img class="w-23" src="/profile/cards/link-4-\${mode}.svg" />
        </div>
        <img class="w-100" src="/profile/cards/footer-\${mode}.svg" />
      \`;
    }

    btn.onclick = () => {
      mode = mode === 'light' ? 'dark' : 'light';
      document.body.classList.toggle('dark', mode === 'dark');
      btn.textContent = mode === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode';
      render();
    };
    render();
  </script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  if (req.url === '/' || req.url === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }
  if (req.url?.startsWith('/profile/cards/') && req.url.endsWith('.svg')) {
    const filePath = path.join(rootDir, req.url);
    try {
      const svg = await fs.readFile(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
      res.end(svg);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`Preview server running at http://localhost:${PORT}`);
});