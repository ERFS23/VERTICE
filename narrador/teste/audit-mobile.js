/* Auditoria de celular: abre cada tela em 375px, tira print e mede estouro lateral, alvos de toque e letra miúda.
   Uso: node narrador/teste/audit-mobile.js [pasta-dos-prints] [light|dark] [largura] */
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const path = require('path'), fs = require('fs');
const out = process.argv[2] || path.join(require('os').tmpdir(), 'mob'), tema = process.argv[3] || 'dark', larg = +process.argv[4] || 375;
fs.mkdirSync(out, { recursive: true });
const INIT = () => {
  const sample = async (i, o) => { const t = window.NDI.EXEMPLO; if (o && o.onText) o.onText({ text: t, delta: t }); return { text: t, truncated: false }; };
  sample.json = async () => { throw { code: 'invalid_json' }; };
  sample.limits = async () => ({ images: { maxCount: 6, maxInputBytes: 2e7, mediaTypes: ['image/png'] } });
  window.claude = { use: async n => (n === 'sample' ? sample : null) };
};
const medir = () => {
  const W = document.documentElement.clientWidth, vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const nome = e => (e.tagName.toLowerCase() + '.' + String(e.className.baseVal ?? e.className).trim().replace(/\s+/g, '.')).slice(0, 44) + ' "' + (e.getAttribute('aria-label') || e.textContent || e.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 26) + '"';
  const rola = e => { for (let p = e.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') return true; } return false; };
  const raiz = document.querySelector('.overlay, .prompter') || document.body;
  const alvos = {}, letras = {}, foge = {};
  raiz.querySelectorAll('button,a[href],summary,select,input:not([type=hidden]):not([type=file]),textarea').forEach(e => { if (!vis(e)) return; const r = e.getBoundingClientRect(); if (e.type === 'checkbox' || e.type === 'range') return; if (r.height < 40) { const k = nome(e).split(' "')[0] + ' h' + Math.round(r.height); alvos[k] = (alvos[k] || 0) + 1; } });
  raiz.querySelectorAll('*').forEach(e => { if (!vis(e)) return; const r = e.getBoundingClientRect(); if (r.right > W + 1 && !rola(e)) foge[nome(e)] = Math.round(r.right);
    if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) { const f = parseFloat(getComputedStyle(e).fontSize); if (f < 12) { const k = nome(e).split(' "')[0] + ' ' + f; letras[k] = (letras[k] || 0) + 1; } } });
  const zoom = [...raiz.querySelectorAll('input:not([type=checkbox]):not([type=range]):not([type=file]),textarea,select')].filter(e => vis(e) && parseFloat(getComputedStyle(e).fontSize) < 16).length;
  return { alturaTela: +(document.documentElement.scrollHeight / innerHeight).toFixed(1), rolagemLateral: document.documentElement.scrollWidth - W, foge, alvos, letras, zoomIOS: zoom };
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: larg, height: 740 }, isMobile: larg < 800, hasTouch: larg < 800, deviceScaleFactor: 1.5, colorScheme: tema });
  const page = await ctx.newPage(); const erros = [];
  page.on('pageerror', e => erros.push(e.message));
  await page.addInitScript(INIT);
  await page.goto('file://' + path.resolve(__dirname, '../index.html'), { waitUntil: 'load' });
  await page.waitForFunction(() => window.NDA && window.NDA.ui.ai === 'on');
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(500);
  const foto = async n => { await page.waitForTimeout(250); await page.screenshot({ path: path.join(out, n + '.png') }); console.log('\n## ' + n + '\n' + JSON.stringify(await page.evaluate(medir), null, 1)); };
  const ids = await page.evaluate(() => [...document.querySelectorAll('#side .nav [data-v]')].map(x => x.dataset.v));
  for (const id of ids) { await page.evaluate(v => { window.NDA.go(v); scrollTo(0, 0); }, id); await foto('v-' + id); }
  // o formulário do Estúdio inteiro, com o botão grudado
  await page.evaluate(() => { window.NDA.go('estudio'); Object.assign(window.NDA.ui.studio, { formatoId: 'lista', ganchoModo: 'meu', ganchoTexto: 'Você paga imposto que não deve e ninguém te avisou.', assunto: 'imposto pago a mais' }); window.NDA.render(); document.querySelector('.slate').scrollIntoView(); scrollBy(0, -60); }); await foto('e-form');
  await page.evaluate(() => scrollBy(0, 560)); await foto('e-form2');
  await page.evaluate(() => { window.NDA.go('estudio'); Object.assign(window.NDA.ui.studio, { temaId: 3, formatoId: 'lista', ganchoId: 1, ganchoModo: 'banco', colchetes: [] }); window.NDA.renderSlate(); });
  await page.evaluate(() => document.querySelector('[data-a="gerar"]').click());
  await page.waitForFunction(() => window.NDA.ui.gen.status === 'done'); await page.waitForTimeout(900); await foto('e-gerado');
  await page.evaluate(() => document.querySelector('#out-bar').scrollIntoView()); await foto('e-roteiro');
  await page.evaluate(() => scrollBy(0, 700)); await foto('e-roteiro2');
  await page.evaluate(() => document.querySelector('[data-a="salvar-estudio"]').click());
  for (const id of ['salvos', 'biblioteca']) { await page.evaluate(v => { window.NDA.go(v); scrollTo(0, 0); }, id); await foto('c-' + id); }
  // janelas
  const janela = async (nome, abrir, arg) => { try { await page.evaluate(abrir, arg); await foto('m-' + nome); } catch (e) { console.log('janela ' + nome + ': ' + e.message.split('\n')[0]); } await page.evaluate(() => window.NDA.closeModal()); };
  await page.evaluate(() => { window.NDA.go('estudio'); scrollTo(0, 0); });
  await janela('mais', () => document.querySelector('#tabbar [data-a="menu"]').click());
  for (const k of ['gancho', 'tema', 'formato']) await janela('picker-' + k, k => { window.NDA.ui.modal = { type: 'picker', k }; window.NDA.renderModal(); }, k);
  await janela('prompter', () => document.querySelector('[data-a="prompter"]').click());
  await janela('prompter-ajustes', () => { document.querySelector('[data-a="prompter"]').click(); document.querySelector('.p-aj').click(); });
  await janela('roteiro', () => { window.NDA.ui.modal = null; window.NDA.go('biblioteca'); document.querySelector('#main .item').click(); });
  await janela('salvo', () => { window.NDA.go('salvos'); document.querySelector('.sv-card .btn').click(); });
  await janela('viral', () => { window.NDA.go('virais'); document.querySelector('[data-a="add-viral"]').click(); });
  console.log('\nerros:', erros);
  await b.close();
})();
