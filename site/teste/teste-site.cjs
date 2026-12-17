/* Teste do site (Vercel) de ponta a ponta, sem chave de verdade: sobe o servidor local com uma Anthropic simulada
   e usa o Chromium. Uso: node site/teste/teste-site.cjs */
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FALHA') + ' ' + m); if (!c) process.exitCode = 1; };
const raiz = path.resolve(__dirname, '../..');
const esperar = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const { subir } = await import(path.join(__dirname, 'mock-anthropic.mjs'));
  const mock = await subir(4101);
  const env = Object.assign({}, process.env, { PORT: '4100', ANTHROPIC_API_KEY: 'sk-teste', APP_PASSWORD: 'segredo-de-teste', ANTHROPIC_BASE_URL: 'http://127.0.0.1:4101' });
  const srv = spawn(process.execPath, [path.join(raiz, 'site/dev-server.mjs')], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => srv.stdout.on('data', d => /Narrador em/.test(String(d)) && r()));
  const URL_ = 'http://127.0.0.1:4100';
  const b = await chromium.launch();
  try {
    // --- o servidor sozinho: sem senha nada passa ---
    const sem = await fetch(URL_ + '/api/ia', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'oi' }] }) });
    ok(sem.status === 401, 'IA recusa quem não entrou (401)');
    const errada = await fetch(URL_ + '/api/entrar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ senha: 'x' }) });
    ok(errada.status === 401 && !errada.headers.get('set-cookie'), 'senha errada não dá cookie');
    const forjado = await fetch(URL_ + '/api/ia', { method: 'POST', headers: { 'content-type': 'application/json', cookie: 'nd_acesso=segredo-de-teste' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'oi' }] }) });
    ok(forjado.status === 401, 'cookie com a senha pura não vale (só a assinatura)');
    ok(mock && (await (await fetch('http://127.0.0.1:4101/_ultimo')).json()).chamadas === 0, 'nada chegou na Anthropic sem acesso');

    // --- o navegador ---
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const erros = []; page.on('pageerror', e => erros.push(e.message));
    await page.route('https://fonts.**', r => r.abort());
    await page.goto(URL_ + '/');
    await page.waitForSelector('#nd-login-form');
    ok(true, 'abre pedindo a senha');
    await page.fill('#nd-senha', 'errada'); await page.click('#nd-entrar');
    await page.waitForFunction(() => /incorreta/.test(document.querySelector('#nd-erro').textContent));
    ok(true, 'senha errada mostra o aviso');
    await page.fill('#nd-senha', 'segredo-de-teste'); await page.click('#nd-entrar');
    await page.waitForFunction(() => !document.querySelector('#nd-login') && window.NDA && window.NDA.ui.ai === 'on');
    ok(true, 'senha certa libera o app com a IA ligada');

    // recarregar não pede de novo (cookie)
    await page.reload();
    await page.waitForFunction(() => window.NDA && window.NDA.ui.ai === 'on');
    ok(await page.locator('#nd-login').count() === 0, 'depois de entrar, recarregar não pede a senha');

    // --- Estúdio gera com fluxo ---
    const clicou = await page.evaluate(() => {
      Object.assign(window.NDA.ui.studio, { temaId: 3, formatoId: 'lista', ganchoId: 1, colchetes: [], ganchoModo: 'banco' }); window.NDA.renderSlate();
      const el = document.querySelector('[data-a="gerar"]'); if (!el || el.disabled) return false;
      el.click(); return true;
    });
    ok(clicou, 'botão de gerar existe');
    await page.waitForFunction(() => window.NDA.ui.gen.status === 'done', null, { timeout: 20000 });
    const raw = await page.evaluate(() => window.NDA.ui.gen.raw);
    ok(/@@CABECALHO[\s\S]*teste de fluxo[\s\S]*@@ABERTURA[\s\S]*Gancho de teste\./.test(raw), 'texto chegou inteiro pelo fluxo: ' + JSON.stringify(raw.slice(0, 60)));
    const u = await (await fetch('http://127.0.0.1:4101/_ultimo')).json();
    ok(u.ultimo.chave === 'sk-teste' && u.ultimo.versao === '2023-06-01', 'a chave do servidor foi usada, nunca vai pro navegador');
    ok(u.ultimo.corpo.model === 'claude-opus-5-5' && u.ultimo.corpo.stream === true && u.ultimo.corpo.max_tokens === 8000, 'Máxima → claude-opus-5-5, em fluxo: ' + u.ultimo.corpo.model);
    const html = await page.content();
    ok(!/sk-teste|segredo-de-teste/.test(html), 'a página não contém chave nem senha');

    // --- Rápida usa o modelo padrão; JSON; erros; imagens ---
    const r = await page.evaluate(async () => {
      const s = await window.claude.use('sample'); const out = {};
      out.json = await s.json('quero JSON', { modelTier: 'default', cache: false });
      try { await s('PEDIDO_429 oi', {}); } catch (e) { out.e429 = e.code; }
      const c = await s('PEDIDO_CORTADO oi', {}); out.cortado = c.truncated;
      const ctl = new AbortController(); let parcial = '';
      setTimeout(() => ctl.abort(), 700);
      try { await s('PEDIDO_LENTO oi', { signal: ctl.signal, onText: ({ text }) => { parcial = text; } }); out.cancel = 'nao'; } catch (e) { out.cancel = e.code; out.parcial = parcial; out.textoNoErro = e.text; }
      // imagem grande: tem que ser reduzida
      const cv = document.createElement('canvas'); cv.width = 3000; cv.height = 2000; const g = cv.getContext('2d');
      g.fillStyle = '#c33'; g.fillRect(0, 0, 3000, 2000); g.fillStyle = '#fff'; g.fillText('x', 100, 100);
      const png = await new Promise(ok => cv.toBlob(ok, 'image/png'));
      await s.json('descreva JSON', { images: [png], modelTier: 'quick' });
      out.lim = await s.limits();
      return out;
    });
    ok(r.json && r.json.ok === true && r.json.modelo === 'claude-sonnet-5-5', 'sample.json lê o JSON dentro da cerca e usa o modelo padrão: ' + JSON.stringify(r.json));
    ok(r.e429 === 'rate_limited', '429 da Anthropic vira rate_limited');
    ok(r.cortado === true, 'max_tokens marca truncated');
    ok(r.cancel === 'cancelled' && /CABECALHO/.test(r.parcial || '') && /CABECALHO/.test(r.textoNoErro || ''), 'abortar vira cancelled e guarda o que já chegou: ' + JSON.stringify([r.cancel, r.parcial, r.textoNoErro]));
    const u2 = await (await fetch('http://127.0.0.1:4101/_ultimo')).json();
    const blocos = u2.ultimo.corpo.messages[0].content;
    ok(Array.isArray(blocos) && blocos[0].type === 'image' && blocos[0].source.media_type === 'image/jpeg' && blocos[blocos.length - 1].type === 'text', 'imagem vai antes do texto, como JPEG');
    ok(u2.ultimo.corpo.model === 'claude-haiku-5-5', 'Rápida (quick) → haiku');
    const bytes = Buffer.from(blocos[0].source.data, 'base64');
    ok(bytes.length < 400000, 'imagem 3000×2000 reduzida (' + Math.round(bytes.length / 1024) + ' KB)');
    ok(r.lim.images.maxCount === 6, 'limites de imagem declarados');
    ok(u2.ultimo.corpo.system && /JSON/.test(u2.ultimo.corpo.system), 'modo JSON pede só JSON');

    // --- sessão expirada no meio: abre a senha de novo e refaz ---
    await ctx.clearCookies();
    const refeito = page.evaluate(async () => { const s = await window.claude.use('sample'); return (await s('oi depois', {})).text; });
    await page.waitForSelector('#nd-login-form', { timeout: 8000 });
    ok(true, 'sem cookie no meio do uso, a senha é pedida de novo');
    await page.fill('#nd-senha', 'segredo-de-teste'); await page.click('#nd-entrar');
    ok(/Gancho de teste/.test(await refeito), 'depois de entrar, o pedido é refeito sozinho');

    // --- aba Agente pelo caminho do site: senha, ponte, JSON dentro da cerca, cartão e aplicação ---
    await page.evaluate(() => window.NDA.go('agente'));
    await page.fill('#ag-input', 'Quero que você saiba uma coisa'); await page.click('#ag-enviar');
    await page.waitForSelector('.ag-acao', { timeout: 15000 });
    ok(/Montei o cartão/.test(await page.locator('.ag-m.agente .ag-b').first().textContent()), 'Agente responde pela ponte do servidor');
    await page.click('.ag-acao [data-a="x-ag-aplicar"]');
    ok(await page.evaluate(() => window.NDA.st.memory.fatos[0].texto) === 'Fato do teste do site', 'cartão do agente aplica no app');
    const ua = await (await fetch('http://127.0.0.1:4101/_ultimo')).json();
    ok(ua.ultimo.corpo.model === 'claude-sonnet-5-5', 'o agente conversa no modelo padrão (rápido o bastante pra chat)');

    // --- vidIQ some, vídeo/prints ficam ---
    await page.evaluate(() => { window.NDA.go('virais'); });
    await page.click('[data-a="add-viral"]');
    const txt = await page.locator('.kl-box').first().textContent();
    ok(/Neste site/.test(txt) && await page.locator('[data-a="x-link-puxar"]').count() === 0, 'sem botão do vidIQ, com aviso do que fazer');
    ok(await page.locator('#v-video').count() === 1, 'upload de vídeo continua');

    // --- salvar no navegador ---
    ok(await page.evaluate(() => window.NDA.ui.store === 'local'), 'sem banco do claude.ai, salva neste navegador');
    ok(!erros.length, 'sem erro na página: ' + erros.slice(0, 3).join(' | '));
  } finally { await b.close(); srv.kill(); mock.close(); }
})().catch(e => { console.error('FALHA geral:', e); process.exitCode = 1; process.exit(1); });
