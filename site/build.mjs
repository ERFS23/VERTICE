// Monta a pasta public/ (o site estático) a partir de narrador/ + site/shim.js. Rodado pela Vercel no build.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(raiz, 'narrador'), out = join(raiz, 'public');

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'w'), { recursive: true });

for (const f of ['data.js', 'engine.js', 'ig-base.js', 'ig-saber.js', 'ig-semana.js', 'ig-agente.js', 'ig-salvos.js', 'ig-ideias.js', 'ig-kit-conteudo.js', 'ig-kit-crescer.js', 'ig-kit-serrano.js', 'ig-link.js', 'app.js'])
  cpSync(join(src, f), join(out, f));
cpSync(join(raiz, 'site', 'shim.js'), join(out, 'shim.js'));
// "Adicionar à tela de início": abre como app, com ícone próprio
cpSync(join(raiz, 'site', 'manifest.webmanifest'), join(out, 'manifest.webmanifest'));
cpSync(join(raiz, 'site', 'icones'), join(out, 'icones'), { recursive: true });
for (const f of ['whisper-core.mjs', 'whisper-worker.mjs']) cpSync(join(src, 'w', f), join(out, 'w', f));

let h = readFileSync(join(src, 'index.html'), 'utf8');
const primeiro = '<script src="data.js" charset="utf-8"></script>';
if (!h.includes(primeiro)) throw new Error('index.html mudou: não achei a tag de data.js pra colocar o shim antes');
h = h.replace(primeiro, '<script src="shim.js" charset="utf-8"></script>\n' + primeiro);
// ferramenta privada: fora dos buscadores
h = h.replace('<meta charset=utf8>', '<meta charset=utf8><meta name="robots" content="noindex,nofollow">' + [
  '<link rel="manifest" href="manifest.webmanifest">',
  '<link rel="icon" type="image/png" href="icones/icone-192.png">',
  '<link rel="apple-touch-icon" href="icones/icone-apple-180.png">',
  '<meta name="apple-mobile-web-app-title" content="Narrador">',
  '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0E1118">',
  '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#EAECF1">'
].join(''));
writeFileSync(join(out, 'index.html'), h);
console.log('site montado em', out);
