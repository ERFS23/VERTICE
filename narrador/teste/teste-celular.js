/* Celular: barra de 5 abas, janela "Mais", botão voltar, rascunho do Estúdio, teleprompter e envio do roteiro.
   Uso: node narrador/teste/teste-celular.js */
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const path = require('path');
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };
const INIT = () => {
  window.__luz = 0; window.__envio = null;
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__luz++; const l = new EventTarget(); l.release = async () => { window.__luz--; l.dispatchEvent(new Event('release')); }; return l; } } });
  navigator.share = async d => { window.__envio = d; };
  const sample = async (i, o) => { const t = window.NDI.EXEMPLO; await new Promise(r => setTimeout(r, 700)); if (o && o.onText) o.onText({ text: t.slice(0, 900), delta: '' }); await new Promise(r => setTimeout(r, 500)); return { text: t, truncated: false }; };
  sample.json = async () => { throw { code: 'invalid_json' }; };
  window.claude = { use: async n => (n === 'sample' ? sample : null) };
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage(); const erros = []; page.on('pageerror', e => erros.push(e.message));
  await page.addInitScript(INIT);
  const abrir = async () => { await page.goto('file://' + path.resolve(__dirname, '../index.html')); await page.waitForFunction(() => window.NDA && window.NDA.ui.ai === 'on'); };
  const tela = () => page.evaluate(() => window.NDA.ui.view), modal = () => page.evaluate(() => window.NDA.ui.modal && window.NDA.ui.modal.type);
  const voltar = async () => { await page.evaluate(() => history.back()); await page.waitForTimeout(150); };
  await abrir();

  // barra e janela "Mais"
  ok((await page.locator('#tabbar button').allInnerTexts()).join() === 'Estúdio,Ideias,Semana,Agente,Mais', 'barra com 4 telas e "Mais"');
  const r = await page.evaluate(() => [...document.querySelectorAll('#tabbar button')].every(x => { const q = x.getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth && q.height >= 44; }));
  ok(r, 'todas as abas cabem na tela, com 44px ou mais');
  await page.tap('#tabbar [data-a="menu"]');
  ok(await page.locator('.menu button').count() === 8, 'a janela "Mais" lista as outras 8 telas');
  ok(await page.locator('.menu-foot .sprint').count() === 1 && /Salvo/.test(await page.locator('.menu-foot').innerText()), 'a janela mostra a meta e onde os dados ficam salvos');
  await page.tap('.menu [data-v="ganchos"]');
  ok(await tela() === 'ganchos' && !(await modal()) && await page.getAttribute('#tabbar [data-a="menu"]', 'aria-current') === 'page', 'escolher uma tela fecha a janela e marca "Mais"');
  await page.tap('#topbar .perfil-bt'); ok(await tela() === 'perfil', 'a foto no topo abre o Perfil');

  // voltar do aparelho
  await voltar(); ok(await tela() === 'ganchos', 'voltar leva pra tela anterior');
  await page.tap('#tabbar [data-a="menu"]'); await voltar();
  ok(!(await modal()) && await tela() === 'ganchos', 'voltar com janela aberta só fecha a janela');
  await page.tap('#tabbar [data-a="menu"]'); await page.tap('.sheet [data-a="fechar"]'); await voltar(); await page.waitForTimeout(150);
  ok(await tela() === 'estudio', 'depois de fechar a janela no X, um voltar já muda de tela');

  // rascunho
  await page.fill('#st-assunto', 'imposto pago a mais por quem vende online'); await page.fill('#st-gancho', 'Você paga imposto que não deve.');
  await page.waitForTimeout(750); await abrir();
  ok(await page.inputValue('#st-assunto') === 'imposto pago a mais por quem vende online' && await page.inputValue('#st-gancho') === 'Você paga imposto que não deve.', 'o que foi digitado volta quando o app reabre');
  ok(await page.locator('#btn-gerar').isEnabled(), 'com o rascunho de volta dá pra gerar');
  await page.evaluate(() => window.scrollTo(0, document.querySelector('.slate').offsetTop));
  const g = await page.evaluate(() => { const x = document.querySelector('#btn-gerar').getBoundingClientRect(), t = document.querySelector('#tabbar').getBoundingClientRect(); return x.bottom <= t.top && x.top > 0; });
  ok(g, 'o botão de gerar fica visível durante o formulário, acima da barra');

  // gerar
  await page.tap('#btn-gerar'); await page.waitForFunction(() => window.NDA.ui.gen.status === 'done'); await page.waitForTimeout(700);
  const y = await page.evaluate(() => [document.querySelector('#out').getBoundingClientRect().top, document.querySelector('#topbar').getBoundingClientRect().bottom]);
  ok(Math.abs(y[0] - y[1]) < 6, `a tela para no começo do roteiro (${Math.round(y[0])} ≈ ${Math.round(y[1])})`);
  ok(await page.evaluate(() => !localStorage.getItem('ndi:rascunho')), 'rascunho some depois que o roteiro fica pronto');
  await page.evaluate(() => scrollBy(0, 900)); await page.waitForTimeout(100);
  const bar = await page.evaluate(() => { const q = document.querySelector('#out-bar').getBoundingClientRect(); return { h: q.height, d: q.top - document.querySelector('#topbar').getBoundingClientRect().bottom }; });
  ok(bar.h < 70 && Math.abs(bar.d) < 2, `barra de ações numa linha só, encostada no topo (${Math.round(bar.h)}px)`);
  ok(await page.locator('#toasts .toast').count() <= 1, 'no máximo um aviso por vez');
  await page.tap('[data-a="enviar-roteiro"]'); ok(await page.evaluate(() => window.__envio && /ROTEIRO/.test(window.__envio.text)), 'Enviar abre a folha do aparelho com o roteiro inteiro');
  ok(await page.locator('.checks-d').count() === 1 && !(await page.locator('.checks-d .tag').first().isVisible()), 'conferências aprovadas ficam recolhidas');
  await page.tap('.checks-d summary'); ok(await page.locator('.checks-d .tag').first().isVisible(), 'e abrem no toque');

  // teleprompter
  await page.tap('[data-a="prompter"]'); await page.waitForTimeout(100);
  const cabe = () => page.evaluate(() => [...document.querySelectorAll('.prompter .ctl > *')].filter(x => getComputedStyle(x).display !== 'none').every(x => x.getBoundingClientRect().bottom <= innerHeight && x.getBoundingClientRect().right <= innerWidth));
  ok(await cabe(), 'controles do teleprompter dentro da tela');
  ok(await page.evaluate(() => window.__luz) === 1, 'tela fica acesa no teleprompter');
  await page.tap('.p-aj'); ok(await page.locator('#p-speed').isVisible() && await cabe(), 'Ajustes abre os outros controles');
  await page.tap('.p-aj'); await page.tap('[data-a="p-play"]'); await page.waitForFunction(() => window.NDA.ui.modal.playing, null, { timeout: 6000 }); await page.waitForTimeout(500);
  ok(await page.evaluate(() => document.querySelector('#p-scroll').scrollTop) > 5, 'o texto rola');
  await voltar(); ok(!(await modal()) && await page.evaluate(() => window.__luz) === 0, 'voltar fecha o teleprompter e solta a tela');

  ok(await page.evaluate(() => document.documentElement.lang) === 'pt-BR', 'página marcada como português');
  // no computador nada disso muda a navegação
  await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(100);
  ok(await page.locator('#side .nav button').count() === 12 && !(await page.locator('#tabbar').isVisible()), 'no computador as 12 telas seguem na lateral');
  ok(!erros.length, 'sem erro de console: ' + erros.slice(0, 3).join(' | '));
  await b.close();
})().catch(e => { console.error('FALHOU geral:', e); process.exitCode = 1; process.exit(); });
