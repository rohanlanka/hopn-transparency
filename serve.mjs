import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { createApi } from './backend.mjs';
import { makeStore } from './storage.mjs';

const types = { '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript' };
const files = new Set(['/index.html', '/style.css', '/app.mjs', '/model.mjs', '/workspace.html', '/workspace.mjs']);
const port = Number(process.env.PORT ?? 3000);
const api = createApi(await makeStore());
createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname.startsWith('/api/')) return api(req, res);
  const file = pathname === '/' ? '/index.html' : pathname;
  if (!files.has(file)) {
    res.writeHead(404).end('Not found');
    return;
  }
  try {
    const body = await readFile(new URL(`./public${file}`, import.meta.url));
    res.writeHead(200, { 'Content-Type': `${types[extname(file)]}; charset=utf-8` }).end(body);
  } catch {
    res.writeHead(500).end('Unable to read asset');
  }
}).listen(port, '127.0.0.1', () => console.log(`Listening on http://127.0.0.1:${port}`));
