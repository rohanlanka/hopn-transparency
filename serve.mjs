import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const types = { '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript' };
const files = new Set(['/index.html', '/style.css', '/app.mjs', '/model.mjs']);
const port = Number(process.env.PORT ?? 3000);
createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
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
