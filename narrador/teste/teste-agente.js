/* Teste da aba Agente: conversa com IA simulada, cartões de ação (aplicar, desfazer, descartar), links de viral,
   Estúdio, temas, persistência e erros. Uso: node narrador/teste/teste-agente.js */
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const path = require('path');

const INIT = () => {
  window.__respostas = []; window.__prompts = [];
  const sample = async () => ({ text: '{}', truncated: false });
  sample.json = async (input, o) => {
    window.__prompts.push(String(input));
    const r = window.__respostas.shift();
    if (r && r.erro) throw r.erro;
    if (r && r.espera) await new Promise((ok, no) => { o.signal.addEventListener('abort', () => no({ code: 'cancelled' })); });
    if (!r) throw { code: 'invalid_json' };
    return r.json;
  };
  sample.limits = async () => ({ images: { maxCount: 6, maxInputBytes: 20000000, mediaTypes: ['image/jpeg', 'image/png'] } });
  window.claude = { use: async n => (n === 'sample' ? sample : null) };
};
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FALHA') + ' ' + m); if (!c) process.exitCode = 1; };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const erros = []; page.on('pageerror', e => erros.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/fonts|ERR_/.test(m.text())) erros.push(m.text()); });
  await page.route('https://fonts.**', r => r.abort());
  await page.addInitScript(INIT);
  const url = 'file://' + path.resolve(__dirname, '../index.html');
  await page.goto(url);
  await page.waitForFunction(() => window.NDA && window.NDA.ui.ai === 'on');

  const responde = (resposta, acoes) => page.evaluate(([r, a]) => window.__respostas.push({ json: { resposta: r, acoes: a } }), [resposta, acoes || []]);
  const fala = async texto => {
    await page.fill('#ag-input', texto); await page.click('#ag-enviar');
    await page.waitForFunction(() => !document.querySelector('.ag-pensa') && !document.querySelector('#ag-enviar').disabled, null, { timeout: 8000 });
  };

  // --- a aba existe, logo depois de Semana ---
  const ordem = await page.$$eval('.nav button[data-v]', bs => bs.map(x => x.dataset.v));
  ok(ordem.includes('agente') && ordem.indexOf('agente') === ordem.indexOf('semana') + 1, 'aba Agente aparece depois de Semana: ' + ordem.join(','));
  await page.click('.nav button[data-v="agente"]');
  await page.waitForSelector('#ag-input');
  ok(await page.locator('.ag-vazio .chip').count() === 4, 'conversa vazia mostra 4 começos de frase');
  await page.click('[data-a="x-ag-modelo"] >> nth=0');
  ok((await page.inputValue('#ag-input')).startsWith('Quero gravar um vídeo sobre'), 'um começo de frase preenche a caixa');
  await page.fill('#ag-input', '');

  // --- vídeo + perfil + memória, com ações inválidas no meio ---
  await responde('Boa ideia. Montei o vídeo pro Estúdio e anotei o que você contou.', [
    { tipo: 'estudio', assunto: 'Por que CTA com palavra-chave não vira cliente', gancho: 'Seu CTA está gastando view e não traz lead', formato: 'comparativo', objetivo: 'comentario', tema: 3, obs: 'citar um caso sem nome' },
    { tipo: 'perfil', campo: 'ofertas', valor: 'Mentoria Contrato Blindado (R$ 997)', modo: 'acrescentar' },
    { tipo: 'perfil', campo: 'seguidores', valor: '48,2 mil', modo: 'substituir' },
    { tipo: 'memoria', categoria: 'fato', texto: 'Atende MEIs e pequenas empresas há 8 anos' },
    { tipo: 'perfil', campo: 'cpf', valor: '123' },          // campo que não existe: descartado
    { tipo: 'viral', link: 'não é link' },                    // link inválido: descartado
    { tipo: 'apagar-tudo' }                                   // ação desconhecida: descartada
  ]);
  await fala('Quero gravar um vídeo sobre CTA que não converte. Meu público são advogados. Lancei a Mentoria Contrato Blindado por R$ 997 e atendo MEIs há 8 anos. Tenho 48,2 mil seguidores.');
  const cartoes = await page.locator('.ag-acao').count();
  ok(cartoes === 4, 'só as 4 ações válidas viram cartão (campo, link e tipo inválidos caem): ' + cartoes);
  const p1 = await page.evaluate(() => window.__prompts[0]);
  ok(/ofertas \(Ofertas/.test(p1) && /FORMATOS/.test(p1) && /OBJETIVOS/.test(p1) && /Quero gravar um vídeo sobre CTA/.test(p1), 'o prompt leva campos do perfil, formatos, objetivos e a mensagem');
  ok(p1.length < 24000, 'o prompt do agente fica enxuto (' + p1.length + ' caracteres)');
  ok(/Responda SOMENTE com JSON/.test(p1) && /Nunca diga que já aplicou/.test(p1), 'o prompt proíbe dizer que já aplicou');
  ok((await page.locator('.ag-m.agente .ag-b').first().textContent()).includes('Montei'), 'resposta aparece no chat');
  ok(await page.locator('.nav button[data-v="agente"] .count').count() === 1, 'a aba mostra que há cartão pendente');

  // aplicar perfil (acrescentar) e desfazer
  const ofertasAntes = await page.evaluate(() => window.NDA.st.profile.ofertas);
  await page.click('.ag-acao:has-text("Ofertas") [data-a="x-ag-aplicar"]');
  let o1 = await page.evaluate(() => window.NDA.st.profile.ofertas);
  ok(o1.startsWith(ofertasAntes) && o1.endsWith('Mentoria Contrato Blindado (R$ 997)') && o1 !== ofertasAntes, 'Aplicar acrescenta no texto que já existia');
  ok(await page.locator('.ag-acao:has-text("Ofertas") .tag.good').count() === 1, 'cartão fica marcado como aplicado');
  await page.click('.ag-acao:has-text("Ofertas") [data-a="x-ag-desfazer"]');
  ok(await page.evaluate(() => window.NDA.st.profile.ofertas) === ofertasAntes, 'Desfazer devolve o texto de antes');

  // número com vírgula e mil
  await page.click('.ag-acao:has-text("Seguidores") [data-a="x-ag-aplicar"]');
  ok(await page.evaluate(() => String(window.NDA.st.profile.seguidores)) === '48200', 'seguidores "48,2 mil" vira 48200');

  // memória, sem duplicar
  await page.click('.ag-acao:has-text("Memória") [data-a="x-ag-aplicar"]');
  ok(await page.evaluate(() => window.NDA.st.memory.fatos[0].texto) === 'Atende MEIs e pequenas empresas há 8 anos', 'fato vai pra memória');

  // Estúdio
  await page.click('.ag-acao:has-text("Vídeo pro Estúdio") [data-a="x-ag-aplicar"]');
  await page.waitForFunction(() => window.NDA.ui.view === 'estudio');
  const sd = await page.evaluate(() => { const s = window.NDA.ui.studio; return { a: s.assunto, g: s.ganchoTexto, gm: s.ganchoModo, f: s.formatoId, o: s.objetivo, t: s.temaId, obs: s.obs }; });
  ok(sd.a === 'Por que CTA com palavra-chave não vira cliente' && sd.g.startsWith('Seu CTA') && sd.gm === 'meu' && sd.f === 'comparativo' && sd.o === 'comentario' && sd.t === 3 && sd.obs === 'citar um caso sem nome', 'cartão do vídeo preenche o Estúdio: ' + JSON.stringify(sd));
  ok(await page.inputValue('#st-assunto') === 'Por que CTA com palavra-chave não vira cliente', 'o campo do Estúdio mostra o assunto');

  // --- voltar: a conversa e o estado dos cartões continuam ---
  await page.click('.nav button[data-v="agente"]');
  await page.waitForSelector('#ag-msgs');
  ok(await page.locator('.ag-acao .tag.good').count() >= 3, 'ao voltar, os cartões continuam marcados');

  // --- links: fallback quando a IA esquece, limpeza de parâmetros, tipo e @ pelo link ---
  await responde('Guardei, é só aplicar.', []);
  await fala('Guarda esses dois pra eu usar depois: https://www.instagram.com/reel/DAbC123xyz/?igsh=MWx0abc e https://www.instagram.com/fulano.criador/p/CxYz987/');
  const lk = await page.evaluate(() => { const m = [...document.querySelectorAll('.ag-m.agente')].pop(); return [...m.querySelectorAll('.ag-link')].map(x => x.textContent); });
  ok(lk.length === 2 && lk[0].includes('DAbC123xyz') && !lk[0].includes('igsh') , 'a IA esqueceu, mas os 2 links viraram cartão, sem parâmetro de rastreio: ' + JSON.stringify(lk));
  const ult = '.ag-m.agente >> nth=-1';
  await page.click('.ag-m.agente >> nth=-1 >> [data-a="x-ag-aplicar-tudo"]');
  const vs = await page.evaluate(() => window.NDA.st.virais.slice(0, 2).map(v => ({ t: v.tipo, h: v.handle, l: v.link })));
  ok(vs.length === 2 && vs[0].t === 'carrossel' && vs[0].h === '@fulano.criador' && vs[1].t === 'reel' && vs[1].l.endsWith('DAbC123xyz/'), 'Aplicar tudo salva os virais: /p/ vira carrossel com @ do link, /reel/ vira reel: ' + JSON.stringify(vs));
  ok(await page.locator('.ag-m.agente >> nth=-1 >> [data-a="x-ag-abrir-viral"]').count() === 2, 'cada viral ganha "Abrir o viral"');
  await page.click('.ag-m.agente >> nth=-1 >> [data-a="x-ag-abrir-viral"] >> nth=0');
  await page.waitForFunction(() => window.NDA.ui.view === 'virais' && window.NDA.ui.modal && window.NDA.ui.modal.type === 'viral');
  ok(true, '"Abrir o viral" leva pra tela e abre o viral');
  await page.evaluate(() => { window.NDA.closeModal(); window.NDA.go('agente'); });

  // link repetido não duplica
  await responde('Esse eu já tinha.', []);
  await fala('Guarda de novo: https://www.instagram.com/reel/DAbC123xyz/');
  await page.click('.ag-m.agente >> nth=-1 >> [data-a="x-ag-aplicar"]');
  ok(await page.evaluate(() => window.NDA.st.virais.length) === 2 && /já estava/i.test(await page.locator('.ag-m.agente >> nth=-1 >> .ag-af').textContent()), 'link repetido não cria outro viral e avisa');

  // --- temas próprios ---
  await responde('Tema anotado.', [{ tipo: 'tema', nome: 'O CTA que espanta cliente', frase: 'Palavra-chave no direct filtra curioso, não comprador.', nota: 'Mostrar antes e depois' }]);
  await fala('Cria um tema novo: o CTA que espanta cliente');
  await page.click('.ag-m.agente >> nth=-1 >> [data-a="x-ag-aplicar"]');
  ok(await page.evaluate(() => (window.NDA.st.bank.temas[46] || {}).nome) === 'O CTA que espanta cliente', 'tema próprio entra no primeiro espaço livre (#46)');
  await page.click('.ag-m.agente >> nth=-1 >> [data-a="x-ag-desfazer"]');
  ok(await page.evaluate(() => !window.NDA.st.bank.temas[46]), 'desfazer libera o espaço');
  await page.evaluate(() => { for (let i = 46; i <= 60; i++) window.NDA.st.bank.temas[i] = { nome: 'x' + i }; });
  await responde('Outro tema.', [{ tipo: 'tema', nome: 'Mais um' }]);
  await fala('Mais um tema');
  await page.click('.ag-m.agente >> nth=-1 >> [data-a="x-ag-aplicar"]');
  ok(/cheios/.test(await page.locator('.ag-m.agente >> nth=-1 >> .ag-af').textContent()), 'sem espaço livre, avisa em vez de sobrescrever');
  await page.evaluate(() => { for (let i = 46; i <= 60; i++) delete window.NDA.st.bank.temas[i]; });

  // --- descartar ---
  await responde('Anotei.', [{ tipo: 'memoria', categoria: 'pref', texto: 'Prefiro frases curtas e sem emoji' }]);
  await fala('Prefiro frases curtas e sem emoji');
  await page.click('.ag-m.agente >> nth=-1 >> [data-a="x-ag-descartar"]');
  ok(await page.evaluate(() => !window.NDA.st.memory.prefs.some(p => /sem emoji/.test(p.texto))) && await page.locator('.ag-m.agente >> nth=-1 >> .tag:has-text("Descartado")').count() === 1, 'Descartar não grava nada');

  // --- erro e tentar de novo, sem duplicar a mensagem ---
  const nUser = () => page.locator('.ag-m.eu').count();
  const antes = await nUser();
  await page.evaluate(() => window.__respostas.push({ erro: { code: 'rate_limited' } }));
  await page.fill('#ag-input', 'Teste de limite'); await page.click('#ag-enviar');
  await page.waitForSelector('[data-a="x-ag-retry"]');
  ok(/Muitas gerações/.test(await page.locator('#ag-status').textContent()), 'erro da IA aparece em português com "Tentar de novo"');
  await responde('Agora foi.', []);
  await page.click('[data-a="x-ag-retry"]');
  await page.waitForFunction(() => document.querySelector('.ag-m.agente:last-child .ag-b') && /Agora foi/.test(document.querySelector('.ag-m.agente:last-child .ag-b').textContent));
  ok(await nUser() === antes + 1, 'tentar de novo não duplica a mensagem');

  // --- parar ---
  await page.evaluate(() => window.__respostas.push({ espera: true }));
  await page.fill('#ag-input', 'Isso vai demorar'); await page.click('#ag-enviar');
  await page.waitForSelector('[data-a="x-ag-parar"]');
  await page.click('[data-a="x-ag-parar"]');
  await page.waitForFunction(() => /Parado/.test(document.querySelector('#ag-status').textContent));
  ok(await page.locator('.ag-pensa').count() === 0 && !(await page.locator('#ag-enviar').isDisabled()), 'Parar interrompe e libera o envio');

  // --- Enter envia, Shift + Enter não ---
  await responde('Recebi.', []);
  const enviadas = await nUser();
  await page.fill('#ag-input', 'linha 1'); await page.press('#ag-input', 'Shift+Enter'); await page.keyboard.type('linha 2');
  ok((await nUser()) === enviadas && (await page.inputValue('#ag-input')) === 'linha 1\nlinha 2', 'Shift + Enter pula linha e não envia');
  await page.fill('#ag-input', 'envia com enter'); await page.press('#ag-input', 'Enter');
  await page.waitForFunction(() => [...document.querySelectorAll('.ag-m.eu .ag-b')].some(x => x.textContent === 'envia com enter'));
  ok(true, 'Enter envia');
  await page.waitForFunction(() => !document.querySelector('.ag-pensa'));

  // --- persistência: recarregar ---
  const total = await page.locator('.ag-m').count();
  await page.reload();
  await page.waitForFunction(() => window.NDA && window.NDA.ui.ai === 'on');
  await page.click('.nav button[data-v="agente"]');
  await page.waitForSelector('#ag-msgs');
  ok(await page.locator('.ag-m').count() === total && await page.locator('.ag-acao.aplicada').count() >= 3, 'depois de recarregar a conversa e os cartões continuam');
  ok(await page.evaluate(() => window.NDA.st.virais.length) === 2 && await page.evaluate(() => String(window.NDA.st.profile.seguidores)) === '48200', 'o que foi aplicado também continua salvo no app');

  // --- visual: escuro/claro/celular, sem rolagem lateral ---
  for (const [w, h, tema] of [[1280, 900, 'dark'], [1280, 900, 'light'], [390, 800, 'dark']]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), tema);
    await page.waitForTimeout(150);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `sem rolagem lateral em ${w}px ${tema}`);
    if (w < 600) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const r = await page.evaluate(() => { const i = document.querySelector('#ag-input').getBoundingClientRect(), t = document.querySelector('#tabbar').getBoundingClientRect(); return { fundoCampo: i.bottom, topoBarra: t.top, altura: window.innerHeight }; });
      ok(r.fundoCampo <= r.topoBarra + 1 && r.fundoCampo <= r.altura, `no celular o campo de digitar fica acima da barra de abas (${Math.round(r.fundoCampo)} <= ${Math.round(r.topoBarra)})`);
    }
    await page.screenshot({ path: path.join(__dirname, 'shots', `agente-${w}-${tema}.png`) });
  }
  await page.click('[data-a="x-ag-nova"]');
  ok(await page.locator('.ag-vazio').count() === 1 && await page.evaluate(() => !localStorage.getItem('ndi:agente:v1') || JSON.parse(localStorage.getItem('ndi:agente:v1')).msgs.length === 0), 'Nova conversa limpa tudo');
  ok(!erros.length, 'sem erro de console: ' + erros.slice(0, 3).join(' | '));
  await b.close();
})().catch(e => { console.error('FALHA geral:', e); process.exitCode = 1; });
