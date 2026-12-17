import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const root = resolve('public');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const path = resolve(root, '.' + pathname);
  try {
    if (path !== root && !path.startsWith(root + sep)) throw new Error('Invalid path');
    const target = extname(path) ? path : resolve(root, 'index.html');
    res.setHeader('content-type', (types[extname(target)] ?? 'application/octet-stream') + (extname(target) === '.webp' ? '' : '; charset=utf-8'));
    res.end(await readFile(target));
  } catch {
    res.statusCode = 404;
    res.end('No encontrado');
  }
}).listen(process.env.PORT ?? 3000, '0.0.0.0');
