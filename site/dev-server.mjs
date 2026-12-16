// Roda o site aqui, igual à Vercel: arquivos de public/ e as funções de api/.
//   ANTHROPIC_API_KEY=sk-ant-... APP_PASSWORD=uma-senha node site/dev-server.mjs   (abre em http://localhost:3000)
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { Readable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, extname, join, normalize } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(raiz, 'public');
execFileSync(process.execPath, [join(raiz, 'site', 'build.mjs')], { stdio: 'inherit' });

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };

async function api(nome, req, res) {
  const arq = join(raiz, 'api', nome + '.mjs');
  if (!/^[a-z0-9-]+$/.test(nome) || !existsSync(arq)) { res.writeHead(404).end('nao achei'); return; }
  const mod = await import(pathToFileURL(arq).href + '?t=' + statSync(arq).mtimeMs);
  const partes = []; for await (const c of req) partes.push(c);
  const corpo = partes.length ? Buffer.concat(partes) : undefined;
  const ctl = new AbortController(); res.on('close', () => ctl.abort());
  const r = new Request('http://' + req.headers.host + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : corpo, signal: ctl.signal });
  const resp = await mod.default.fetch(r);
  const cab = {}; resp.headers.forEach((v, k) => { cab[k] = v; });
  const sc = resp.headers.getSetCookie ? resp.headers.getSetCookie() : []; if (sc.length) cab['set-cookie'] = sc;
  res.writeHead(resp.status, cab);
  if (!resp.body) { res.end(); return; }
  Readable.fromWeb(resp.body).on('error', () => res.end()).pipe(res);
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return await api(url.pathname.slice(5), req, res);
    const rel = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
    let arq = join(pub, rel === '/' || rel === '\\' ? 'index.html' : rel);
    if (!arq.startsWith(pub) || !existsSync(arq) || statSync(arq).isDirectory()) { res.writeHead(404).end('nao achei'); return; }
    res.writeHead(200, { 'content-type': TIPOS[extname(arq)] || 'application/octet-stream' }).end(readFileSync(arq));
  } catch (e) { console.error(e); if (!res.headersSent) res.writeHead(500); res.end('erro'); }
}).listen(+process.env.PORT || 3000, () => console.log('Narrador em http://localhost:' + (process.env.PORT || 3000)));
