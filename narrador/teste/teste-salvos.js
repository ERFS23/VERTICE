/* Teste do banco Salvos: botão Salvar do Estúdio, esteira de stories, carrossel ligado ao roteiro, atualizar salvo,
   aba Salvos (busca, filtros, janela completa, copiar, anotação, reabrir no Estúdio, apagar) e persistência.
   Uso: node narrador/teste/teste-salvos.js */
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const path = require('path');

const INIT = () => {
  window.__json = [];
  const sample = async (input, o) => {
    const t = window.NDI.EXEMPLO;
    if (o && o.onText) o.onText({ text: t, delta: t });
    return { text: t, truncated: false };
  };
  sample.json = async () => { const r = window.__json.shift(); if (!r) throw { code: 'invalid_json' }; return r; };
  sample.limits = async () => ({ images: { maxCount: 6, maxInputBytes: 2e7, mediaTypes: ['image/png'] } });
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
  await page.goto('file://' + path.resolve(__dirname, '../index.html'));
  await page.waitForFunction(() => window.NDA && window.NDA.ui.ai === 'on');
  const salvos = () => page.evaluate(() => window.NDA.st.salvos);
  const rotuloBtn = () => page.locator('#out-bar [data-a="salvar-estudio"]').textContent().then(t => t.trim());

  // --- sem roteiro gerado não há botão (só o exemplo na tela) ---
  ok(await page.locator('#out-bar [data-a="salvar-estudio"]').count() === 1, 'o botão Salvar aparece já no exemplo do Estúdio (antes de gerar)');
  await page.click('#out-bar [data-a="salvar-estudio"]');
  ok(/Gere um roteiro antes de salvar/.test(await page.locator('#toasts').textContent()) && (await salvos()).length === 0, 'no exemplo, tocar em Salvar explica o que fazer e não guarda nada');
  await page.locator('#out-bar').screenshot({ path: path.join(__dirname, 'shots', 'salvos-barra-exemplo.png') });

  // --- gerar um roteiro ---
  await page.evaluate(() => { Object.assign(window.NDA.ui.studio, { temaId: 3, formatoId: 'lista', ganchoId: 1, ganchoModo: 'banco', colchetes: [] }); window.NDA.renderSlate(); });
  await page.click('[data-a="gerar"]');
  await page.waitForFunction(() => window.NDA.ui.gen.status === 'done');
  const ordem = await page.$$eval('#out-bar button', bs => bs.map(x => x.dataset.a));
  ok(ordem.indexOf('salvar-estudio') === ordem.indexOf('copiar-tudo') + 1, 'Salvar fica logo depois de Fala e Tudo: ' + ordem.join(','));
  ok(await rotuloBtn() === 'Salvar', 'o botão começa como "Salvar"');
  await page.locator('#out-bar').screenshot({ path: path.join(__dirname, 'shots', 'salvos-barra-salvar.png') });
  ok(/Rascunho na Biblioteca/.test(await page.locator('#out-bar').textContent()), 'o rascunho automático agora se chama "Rascunho na Biblioteca"');

  // --- salvar ---
  await page.click('#out-bar [data-a="salvar-estudio"]');
  let sv = await salvos();
  const script = await page.evaluate(() => window.NDA.scriptById(window.NDA.ui.gen.scriptId));
  ok(sv.length === 1 && sv[0].scriptId === script.id && sv[0].raw === script.raw && sv[0].titulo === script.titulo, 'Salvar cria o item com o roteiro inteiro');
  ok(sv[0].temaId === 3 && sv[0].formatoId === 'lista' && sv[0].ganchoId === 1, 'guarda tema, formato e gancho');
  ok(await rotuloBtn() === 'Salvo', 'depois de salvar o botão vira "Salvo"');
  await page.waitForTimeout(350); await page.locator('#out-bar').screenshot({ path: path.join(__dirname, 'shots', 'salvos-barra-salvo.png') });
  ok(/^1$/.test((await page.locator('.nav button[data-v="salvos"] .count').textContent()).trim()), 'a aba Salvos mostra 1');
  await page.click('#out-bar [data-a="salvar-estudio"]'); // já salvo: só abre
  await page.waitForFunction(() => window.NDA.ui.view === 'salvos' && window.NDA.ui.modal && window.NDA.ui.modal.type === 'salvo');
  ok((await salvos()).length === 1, 'tocar em "Salvo" abre o item e não duplica');
  await page.evaluate(() => { window.NDA.closeModal(); window.NDA.go('estudio'); });

  // --- esteira de stories depois de salvar: pede pra atualizar ---
  await page.evaluate(() => window.__json.push({ stories: [
    { tipo: 'Bastidor', gancho: 1, fala: 'Vou gravar um vídeo sobre CTA agora.', textoNaTela: 'Gravando', interacao: 'Enquete: você usa CTA?' },
    { tipo: 'Dor', gancho: null, fala: 'Seu CTA espanta cliente.', textoNaTela: '', interacao: 'Caixinha de pergunta' },
    { tipo: 'Ponte', gancho: null, fala: 'O Reel sai em 1 hora.', textoNaTela: 'Reel no ar', interacao: '' }] }));
  await page.click('[data-a="stories"]');
  await page.waitForSelector('.storycards');
  ok(await rotuloBtn() === 'Atualizar salvo', 'gerar a esteira de stories depois de salvar muda o botão para "Atualizar salvo"');
  await page.waitForTimeout(350); await page.locator('#out-bar').screenshot({ path: path.join(__dirname, 'shots', 'salvos-barra-atualizar.png') });
  await page.click('#out-bar [data-a="salvar-estudio"]');
  sv = await salvos();
  ok(sv.length === 1 && sv[0].stories && sv[0].stories.length === 3 && sv[0].stories[1].fala === 'Seu CTA espanta cliente.', 'Atualizar salvo guarda as 3 stories no mesmo item');
  ok(await rotuloBtn() === 'Salvo', 'e volta a "Salvo"');

  // --- carrossel feito a partir do roteiro fica ligado a ele ---
  await page.click('[data-a="virar-carrossel"]');
  await page.waitForFunction(() => window.NDA.ui.view === 'kit' && window.NDX.state.kit.ativo === 'carrossel');
  await page.evaluate(() => window.__json.push({ formula: 'lista', objetivo: 'salvamentos', porque: 'Lista de 5 itens salva bem.', slides: [
    { papel: 'gancho', titulo: 'Seu CTA espanta cliente', texto: 'Veja o erro', visual: 'foto' }, { papel: 'valor', titulo: 'Erro 1', texto: 'Palavra-chave filtra curioso' },
    { papel: 'valor', titulo: 'Erro 2', texto: 'Promessa vaga' }, { papel: 'cta', titulo: 'Salve esse post', texto: 'Pra revisar seu CTA' }],
    legenda: 'Seu CTA pode estar espantando cliente.\n\nSalve pra revisar.', hashtags: ['#cta', '#vendas'] }));
  await page.click('[data-a="x-kc-car-gerar"]');
  await page.waitForSelector('.kc-slide');
  await page.click('[data-a="x-kc-car-salvar"]');
  const peca = await page.evaluate(() => window.NDA.st.pecas[0]);
  ok(peca && peca.tipo === 'carrossel' && peca.scriptId === script.id, 'o carrossel salvo no Kit ganha o vínculo com o roteiro');
  await page.evaluate(() => window.NDA.go('estudio'));
  await page.waitForSelector('#out-bar [data-a="salvar-estudio"]');
  ok(await rotuloBtn() === 'Atualizar salvo', 'carrossel novo também pede "Atualizar salvo"');
  await page.click('#out-bar [data-a="salvar-estudio"]');
  sv = await salvos();
  ok(sv[0].pecas.length === 1 && sv[0].pecas[0].res.slides.length === 4, 'o salvo agora leva o carrossel junto (4 slides)');

  // --- carrossel de outro assunto não se prende ao roteiro ---
  await page.evaluate(() => { window.NDA.go('kit'); window.NDX.abrirFerramenta('carrossel', { tema: 'Outro assunto', base: 'texto de outra coisa', origem: '' }); window.__json.push({ slides: [{ titulo: 'a', texto: 'b' }, { titulo: 'c', texto: 'd' }, { titulo: 'e', texto: 'f' }] }); });
  await page.click('[data-a="x-kc-car-gerar"]'); await page.waitForSelector('.kc-slide');
  await page.click('[data-a="x-kc-car-salvar"]');
  ok(await page.evaluate(() => window.NDA.st.pecas.filter(p => p.scriptId).length) === 1, 'carrossel de outro tema não é ligado ao roteiro');

  // --- ajuste do roteiro: versão anterior entra no salvo ---
  await page.evaluate(() => { window.NDA.go('estudio'); const s = window.NDA.scriptById(window.NDA.ui.gen.scriptId); s.anterior = s.raw; s.raw = s.raw + '\n(ajustado)'; window.NDA.renderOut(); });
  ok(await rotuloBtn() === 'Atualizar salvo', 'um ajuste no roteiro pede "Atualizar salvo"');
  await page.click('#out-bar [data-a="salvar-estudio"]');
  sv = await salvos();
  ok(/ajustado/.test(sv[0].raw) && sv[0].anterior && !/ajustado/.test(sv[0].anterior), 'guarda o roteiro ajustado e a versão de antes');

  // --- aba Salvos ---
  await page.click('.nav button[data-v="salvos"]');
  await page.waitForSelector('.sv-card');
  const card = await page.locator('.sv-card').first().textContent();
  ok(/3 stories/.test(card) && /Carrossel/.test(card), 'o cartão mostra "3 stories" e "Carrossel"');
  await page.fill('#sv-q', 'zzzz');
  ok(await page.locator('.sv-card').count() === 0 && /Nenhum salvo encontrado/.test(await page.locator('#sv-lista').textContent()), 'busca sem resultado avisa');
  await page.fill('#sv-q', (script.titulo || '').slice(0, 6));
  ok(await page.locator('.sv-card').count() === 1, 'busca pelo título acha o item');
  await page.fill('#sv-q', '');
  await page.click('[data-a="x-sv-filtro"][data-f="stories"]'); ok(await page.locator('.sv-card').count() === 1, 'filtro "Com stories"');
  await page.click('[data-a="x-sv-filtro"][data-f="carrossel"]'); ok(await page.locator('.sv-card').count() === 1, 'filtro "Com carrossel"');
  await page.click('[data-a="x-sv-filtro"][data-f="todos"]');

  // --- janela do salvo: tudo junto ---
  await page.click('[data-a="x-sv-abrir"]');
  await page.waitForSelector('.sheet [data-a="x-sv-copiar"]');
  const t = await page.locator('.sheet').textContent();
  ok(/Esteira Stories/.test(t) && /Seu CTA espanta cliente/.test(t) && /Carrossel feito a partir/.test(t) && /Palavra-chave filtra curioso/.test(t) && /Versão de antes do último ajuste/.test(t) && /Roteiro/.test(t), 'a janela mostra roteiro, stories, carrossel e versão anterior');
  await page.evaluate(() => { window.__copiado = []; window.NDA.copy = (txt, l) => window.__copiado.push([l, txt]); });
  await page.click('.sheet [data-a="x-sv-copiar"]');
  const cp = await page.evaluate(() => window.__copiado[0]);
  ok(cp && /ESTEIRA DE STORIES/.test(cp[1]) && /Story 2 · Dor/.test(cp[1]) && /Slide 1: Seu CTA espanta cliente/.test(cp[1]) && /ROTEIRO/.test(cp[1]), 'Copiar tudo junta roteiro, stories e carrossel');
  await page.click('.sheet [data-a="x-sv-copiar-fala"]');
  ok(await page.evaluate(() => window.__copiado[1][0]) === 'Fala', 'Só a fala');
  await page.fill('#sv-nota', 'Postar terça às 19h');
  await page.waitForTimeout(900);
  ok((await salvos())[0].nota === 'Postar terça às 19h', 'a anotação salva sozinha');
  await page.click('.sheet [data-a="x-sv-abrir-peca"]');
  await page.waitForFunction(() => window.NDA.ui.view === 'kit' && window.NDX.toolState('carrossel').res);
  ok(await page.evaluate(() => window.NDX.toolState('carrossel').res.slides.length) === 4, '"Abrir no Kit" reabre o carrossel salvo');
  await page.evaluate(() => window.NDA.go('salvos'));

  // --- visual ---
  for (const [w, h, tema] of [[1280, 900, 'dark'], [1280, 900, 'light'], [390, 800, 'dark']]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(x => document.documentElement.setAttribute('data-theme', x), tema);
    await page.waitForSelector('.sv-card');
    await page.evaluate(() => { const t = document.querySelector('#toasts'); if (t) t.innerHTML = ''; });
    await page.waitForTimeout(350);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `sem rolagem lateral em ${w}px ${tema}`);
    await page.screenshot({ path: path.join(__dirname, 'shots', `salvos-${w}-${tema}.png`) });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); const id = window.NDA.st.salvos[0].id; window.NDA.ui.modal = { type: 'salvo', id }; window.NDA.renderModal(); });
  await page.waitForSelector('.sheet .sv-sec');
  await page.evaluate(() => { const t = document.querySelector('#toasts'); if (t) t.innerHTML = ''; });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(__dirname, 'shots', 'salvos-janela.png') });
  await page.evaluate(() => window.NDA.closeModal());

  // --- persistência ---
  await page.reload();
  await page.waitForFunction(() => window.NDA && window.NDA.ui.ai === 'on');
  const dep = await page.evaluate(() => { const s = window.NDA.st.salvos; return { n: s.length, st: s[0] && s[0].stories.length, pe: s[0] && s[0].pecas.length, nota: s[0] && s[0].nota }; });
  ok(dep.n === 1 && dep.st === 3 && dep.pe === 1 && dep.nota === 'Postar terça às 19h', 'depois de recarregar o salvo continua inteiro: ' + JSON.stringify(dep));

  // --- reabrir no Estúdio, mesmo com o roteiro apagado da Biblioteca ---
  await page.evaluate(() => { const id = window.NDA.st.salvos[0].scriptId; window.NDA.st.scripts = window.NDA.st.scripts.filter(s => s.id !== id); window.NDA.go('salvos'); });
  await page.click('[data-a="x-sv-estudio"]');
  await page.waitForFunction(() => window.NDA.ui.view === 'estudio' && window.NDA.ui.gen.scriptId);
  const re = await page.evaluate(() => ({ raw: window.NDA.ui.gen.raw.includes('(ajustado)'), st: (window.NDA.ui.gen.storiesRes || []).length, bib: window.NDA.st.scripts.some(s => s.id === window.NDA.ui.gen.scriptId) }));
  ok(re.raw && re.st === 3 && re.bib, 'Reabrir no Estúdio refaz o roteiro na Biblioteca e traz as stories de volta');
  ok(await rotuloBtn() === 'Salvo', 'e o botão continua "Salvo"');

  // --- apagar (confirma em 2 toques) ---
  await page.evaluate(() => { window.NDA.go('salvos'); });
  await page.click('[data-a="x-sv-abrir"]');
  await page.click('.sheet [data-a="x-sv-apagar"]');
  ok((await salvos()).length === 1 && /Confirmar/.test(await page.locator('.sheet [data-a="x-sv-apagar"]').textContent()), 'apagar pede confirmação');
  await page.click('.sheet [data-a="x-sv-apagar"]');
  ok((await salvos()).length === 0 && await page.locator('.kit-empty').count() === 1, 'depois de confirmar, o salvo some e a lista volta ao vazio');
  ok(await page.evaluate(() => window.NDA.st.scripts.length > 0), 'o roteiro continua na Biblioteca');
  await page.evaluate(() => window.NDA.go('estudio'));
  ok(await rotuloBtn() === 'Salvar', 'o Estúdio volta a oferecer "Salvar"');
  ok(!erros.length, 'sem erro de console: ' + erros.slice(0, 3).join(' | '));
  await b.close();
})().catch(e => { console.error('FALHA geral:', e); process.exitCode = 1; });
