/* Teste da aba Ideias: importar PDF, Word, TXT e texto colado (separando em ideias sem IA), banner do lote, busca e filtros,
   janela da ideia (edição que salva sozinha), Organizar e Separar com IA, levar pro Estúdio, gerar direto, status, persistência,
   ação do Agente e visual. Os arquivos de teste são gerados aqui (conteúdo fictício).
   O pdf.js (cdnjs) é servido de uma cópia local; sem ela o teste baixa o pacote pdfjs-dist 3.11.174 via npm.
   Uso: node narrador/teste/teste-ideias.js [pasta com pdf.min.js e pdf.worker.min.js] */
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const path = require('path'), fs = require('fs'), os = require('os');
const { execSync } = require('child_process');

const ok = (c, m) => { console.log((c ? 'ok   ' : 'FALHA') + ' ' + m); if (!c) process.exitCode = 1; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ideias-'));

function pdfjsDir() {
  const dado = process.argv[2];
  if (dado && fs.existsSync(path.join(dado, 'pdf.min.js'))) return dado;
  execSync('npm pack pdfjs-dist@3.11.174 --silent', { cwd: tmp, stdio: 'ignore' });
  execSync('tar xzf pdfjs-dist-3.11.174.tgz', { cwd: tmp });
  return path.join(tmp, 'package', 'build');
}
function criarDocx(arq, paragrafos) {
  const xml = '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    paragrafos.map(([t, lista]) => `<w:p>${lista ? '<w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>' : ''}<w:r><w:t xml:space="preserve">${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</w:t></w:r></w:p>`).join('') + '</w:body></w:document>';
  fs.writeFileSync(path.join(tmp, 'document.xml'), xml);
  execSync(`python3 -c "
import zipfile
z = zipfile.ZipFile(r'${arq}', 'w', zipfile.ZIP_DEFLATED)
z.writestr('[Content_Types].xml', '<?xml version=\\"1.0\\"?><Types xmlns=\\"http://schemas.openxmlformats.org/package/2006/content-types\\"><Default Extension=\\"xml\\" ContentType=\\"application/xml\\"/></Types>')
z.write(r'${path.join(tmp, 'document.xml')}', 'word/document.xml')
z.close()"`);
}
const HTML_PDF = `<html><body style="font:14px sans-serif">
<p style="background:yellow"><b>Roteiro Loja — VOCÊ TEM ESSE PRODUTO? PODE JOGAR FORA! &nbsp;&nbsp; ---- 1º Ideia</b></p>
<p>Duração estimada: 35–45 segundos</p><p><b>CENA 1 — O GANCHO (0–7s)</b></p><p>Imagem: várias caixas enfileiradas.</p><p><b>MARIA:</b><br>"Você tem esse produto? Pode jogar fora!"</p>
<p><b>CENA 2 — A SOLUÇÃO (7–40s)</b></p><p>Imagem: close na marca WQ.</p><p>Texto na tela: <b>UM NOVO PADRÃO</b></p>
<div style="page-break-before:always"></div>
<p style="background:yellow"><b>Roteiro 2 — SUA EMPRESA NÃO CUIDA NEM DA ÁGUA QUE OFERECE? &nbsp; ---------- 2º Ideia</b></p>
<p><b>CENA 1 — A REUNIÃO (0–10s)</b></p><p>Ambiente: sala de reunião.</p><p><b>MARIA:</b><br>"Gente, eu acabei de sair de uma empresa e estou indignada!"</p>
<p><b>CENA 2 — O FECHAMENTO (10–60s)</b></p><p>Empresário, faça uma pergunta hoje.</p>
<div style="page-break-before:always"></div>
<p style="background:yellow"><b>Roteiro 3 — A EXPERIÊNCIA DE RECEBER UM REFIL WQ</b></p>
<p><b>CENA 1 — A CHEGADA (0–5s)</b></p><ul><li>Caixa WQ chegando à mesa.</li></ul><p>Texto na tela: "SEU PRÓXIMO REFIL ACABOU DE CHEGAR!"</p>
<p><b>CENA 2 — O FECHAMENTO (35–45s)</b></p><p>WQ PURIFICADORES</p></body></html>`;

const INIT = () => {
  window.__json = [];
  const sample = async (input, o) => { const t = window.NDI.EXEMPLO; if (o && o.onText) o.onText({ text: t, delta: t }); return { text: t, truncated: false }; };
  sample.json = async () => { const r = window.__json.shift(); if (!r) throw { code: 'invalid_json' }; return r; };
  sample.limits = async () => ({ images: { maxCount: 6, maxInputBytes: 2e7, mediaTypes: ['image/png'] } });
  window.claude = { use: async n => (n === 'sample' ? sample : null) };
};

(async () => {
  const dirPdfjs = pdfjsDir();
  const b = await chromium.launch();
  try {
  // arquivos de teste
  const gp = await b.newPage(); await gp.setContent(HTML_PDF); await gp.pdf({ path: path.join(tmp, 'Roteiros Loja - Ideias.pdf'), format: 'A4' }); await gp.close();
  criarDocx(path.join(tmp, 'ideias.docx'), [['Ideia 1 — Bastidor da entrega'], ['Mostrar a equipe separando os pedidos.'], ['Cenas:', false], ['Caixa saindo do estoque', true], ['Ideia 2 — Cliente conta o antes e depois'], ['Depoimento curto de 20 segundos.']]);
  fs.writeFileSync(path.join(tmp, 'solta.txt'), 'Ideia solta: mostrar o erro mais comum de quem monta o próprio escritório.\nVídeo: câmera no ombro, sem cortes.\nTermina com a pergunta: você faria diferente?');
  fs.writeFileSync(path.join(tmp, 'sem-marcas.txt'), 'Primeira ideia sobre bastidor: mostrar o dia de um técnico instalando o produto, do início ao fim.\n\nSegunda ideia sobre cliente: depoimento rápido do dono de uma padaria que trocou de fornecedor.\n\nTerceira ideia sobre mito: três coisas que todo mundo acha que é verdade sobre filtragem.');
  fs.writeFileSync(path.join(tmp, 'x.doc'), 'binário');

  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const erros = []; page.on('pageerror', e => erros.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/fonts|ERR_|Failed to load resource/.test(m.text())) erros.push(m.text()); });
  await page.route('https://fonts.**', r => r.abort());
  await page.route('https://cdnjs.cloudflare.com/**', r => { const f = r.request().url().split('/').pop(); const p = path.join(dirPdfjs, f); if (!fs.existsSync(p)) return r.abort(); r.fulfill({ body: fs.readFileSync(p), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }); });
  await page.addInitScript(INIT);
  await page.goto('file://' + path.resolve(__dirname, '../index.html'));
  await page.waitForFunction(() => window.NDA && window.NDA.ui.ai === 'on');
  const ideias = () => page.evaluate(() => window.NDA.st.ideias);
  const importa = async arq => { await page.setInputFiles('#id-arquivo', path.join(tmp, arq)); await page.waitForFunction(() => !document.querySelector('#id-drop .thinking'), null, { timeout: 30000 }); };

  // --- a aba ---
  const ordem = await page.$$eval('.nav button[data-v]', bs => bs.map(x => x.dataset.v));
  ok(ordem.indexOf('ideias') === ordem.indexOf('estudio') + 1, 'a aba Ideias vem logo depois do Estúdio: ' + ordem.join(','));
  await page.click('.nav button[data-v="ideias"]');
  await page.waitForSelector('#id-drop');
  ok(await page.locator('.kit-empty').count() === 1 && /Nenhuma ideia guardada/.test(await page.locator('#id-lista').textContent()), 'começa vazia, explicando o que fazer');

  // --- PDF com 3 ideias ---
  await importa('Roteiros Loja - Ideias.pdf');
  let L = await ideias();
  ok(L.length === 3, 'o PDF vira 3 ideias: ' + L.length);
  const tit = (await page.$$eval('.id-card h3', hs => hs.map(h => h.textContent)));
  ok(tit[0] === 'Você tem esse produto? Pode jogar fora!' && tit[1] === 'Sua empresa não cuida nem da água que oferece?' && tit[2] === 'A experiência de receber um refil WQ', 'títulos limpos, sem o "Roteiro N —" nem o "---- 1º Ideia", e a sigla WQ preservada: ' + JSON.stringify(tit));
  const i1 = L.find(x => x.titulo.startsWith('Você tem'));
  ok(/CENA 1 — O GANCHO/.test(i1.texto) && /CENA 2/.test(i1.texto) && !/CENA 1 — A REUNIÃO/.test(i1.texto), 'cada ideia fica com o texto original só dela');
  ok(i1.meta.cenas === 2 && i1.meta.duracao === '35–45 s' && i1.gancho === 'Você tem esse produto? Pode jogar fora!', 'detecta cenas, duração e a primeira fala: ' + JSON.stringify([i1.meta, i1.gancho]));
  ok(L.find(x => x.titulo.startsWith('A experiência')).meta.duracao === '≈ 45 s', 'sem "duração estimada", usa o fim da última cena');
  ok(L.every(x => x.status === 'nova' && x.fonte.tipo === 'pdf' && x.fonte.nome === 'Roteiros Loja - Ideias.pdf'), 'todas entram como Nova, com o nome do arquivo');
  ok((await ideias()).every(x => !x.scriptId) && await page.evaluate(() => window.NDA.st.scripts.length) === await page.evaluate(() => window.NDA.st.scripts.length), 'nada foi gerado: só arquivado');
  ok(await page.evaluate(() => window.NDA.ui.gen.status) === 'idle', 'o Estúdio continua parado');
  ok(/3 ideias guardadas de “Roteiros Loja - Ideias.pdf”/.test(await page.locator('.id-lote').textContent()), 'aviso do lote com o nome do arquivo');
  ok(/^3$/.test((await page.locator('.nav button[data-v="ideias"] .count').textContent()).trim()), 'a aba mostra 3');

  // --- banner: juntar e desfazer ---
  await page.click('[data-a="x-id-lote-juntar"]');
  L = await ideias();
  ok(L.length === 1 && L[0].titulo === 'Roteiros Loja - Ideias' && /Roteiro 3/.test(L[0].texto) && /Roteiro Loja/.test(L[0].texto) && /Roteiro 2/.test(L[0].texto), '"Juntar numa ideia só" funde as 3 em uma, com o texto todo');
  await page.click('[data-a="x-id-lote-desfazer"]');
  ok((await ideias()).length === 0, '"Desfazer a importação" remove o lote');
  await importa('Roteiros Loja - Ideias.pdf');
  ok((await ideias()).length === 3, 'importar de novo traz as 3 de volta');

  // --- Word, TXT, formato inválido ---
  await importa('ideias.docx');
  L = await ideias();
  const dx = L.filter(x => x.fonte.tipo === 'docx').sort((x, y) => y.createdAt - x.createdAt); // a tela ordena por data, a 1ª do documento no topo
  ok(dx.length === 2 && dx[0].titulo === 'Bastidor da entrega' && /• Caixa saindo do estoque/.test(dx.map(x => x.texto).join('\n')) && dx[1].titulo === 'Cliente conta o antes e depois', 'Word (.docx) lido e separado em 2 ideias, com marcador de lista: ' + JSON.stringify(dx.map(x => x.titulo)));
  await importa('solta.txt');
  L = await ideias();
  const tx = L.filter(x => x.fonte.tipo === 'texto');
  ok(tx.length === 1 && /Vídeo: câmera no ombro/.test(tx[0].texto), 'TXT com a palavra "Vídeo:" no meio não é cortado em dois');
  await page.setInputFiles('#id-arquivo', path.join(tmp, 'x.doc'));
  await page.waitForFunction(() => /Não leio o formato/.test(document.querySelector('#id-drop').textContent));
  ok(true, 'formato que o app não lê (.doc) avisa o que fazer');

  // --- texto colado ---
  await page.fill('#id-texto', 'Ideia 1: mostrar o erro do contrato.\nDetalhe um.\n\nIdeia 2: mostrar o acerto.\nDetalhe dois.');
  await page.click('[data-a="x-id-guardar"]');
  L = await ideias();
  ok(L.filter(x => x.fonte.tipo === 'colado').length === 2 && await page.inputValue('#id-texto') === '', 'texto colado com "Ideia 1/Ideia 2" vira 2 ideias e limpa a caixa');
  await page.fill('#id-texto', 'Uma ideia curta sem título, sobre bastidores da equipe.'); await page.fill('#id-titulo', 'Bastidores da equipe');
  await page.click('[data-a="x-id-guardar"]');
  ok((await ideias()).some(x => x.titulo === 'Bastidores da equipe' && x.fonte.tipo === 'colado'), 'com título digitado, guarda uma ideia só com esse título');

  // --- busca e filtros ---
  await page.fill('#id-q', 'padrão');
  ok(await page.locator('.id-card').count() === 1, 'busca acha pelo texto de dentro da ideia');
  await page.fill('#id-q', '');
  await page.click('[data-a="x-id-filtro"][data-f="gerada"]');
  ok(await page.locator('.id-card').count() === 0, 'filtro "Geradas" vazio por enquanto');
  await page.click('[data-a="x-id-filtro"][data-f="todas"]');

  // --- abrir, editar (salva sozinho) ---
  await page.click('.id-card:has-text("Você tem esse produto") [data-a="x-id-abrir"]');
  await page.waitForSelector('.sheet #x-ideias-ed-titulo');
  await page.fill('#x-ideias-ed-titulo', 'Você tem esse produto? Jogue fora (versão curta)');
  await page.selectOption('#x-ideias-ed-formatoId', 'comparativo');
  await page.fill('#x-ideias-ed-nota', 'Gravar quinta');
  await page.waitForTimeout(800);
  const ed = (await ideias()).find(x => x.nota === 'Gravar quinta');
  ok(ed && ed.titulo.endsWith('(versão curta)') && ed.formatoId === 'comparativo', 'edição de título, formato e anotação salva sozinha');
  await page.fill('#x-ideias-ed-texto', ed.texto + '\nCENA EXTRA — 45–50s');
  await page.waitForTimeout(800);
  ok((await ideias()).find(x => x.id === ed.id).meta.cenas === 3, 'ao editar o texto, as cenas são recontadas');

  // --- organizar com IA ---
  await page.evaluate(() => window.__json.push({ ideias: [{ i: 1, resumo: 'Provoca quem usa o produto sem saber do refil, e leva ao teste.', gancho: 'Você tem esse produto? Pode jogar fora!', formato: 'react', objetivo: 'compartilhamento', tags: ['refil', 'provocação', 'produto', 'teste', 'extra'] }] }));
  await page.click('.sheet [data-a="x-id-organizar"]');
  await page.waitForFunction(id => window.NDA.st.ideias.find(x => x.id === id).organizada, ed.id);
  const org = (await ideias()).find(x => x.id === ed.id);
  ok(org.resumo.startsWith('Provoca') && org.formatoId === 'react' && org.objetivo === 'compartilhamento' && org.tags.length === 4, 'Organizar com IA preenche resumo, formato, objetivo e até 4 tags');
  ok(await page.inputValue('#x-ideias-ed-resumo') === org.resumo, 'e a janela mostra o que a IA preencheu');

  // --- levar pro Estúdio (não gera) ---
  const scriptsAntes = await page.evaluate(() => window.NDA.st.scripts.length);
  await page.click('.sheet [data-a="x-id-estudio"]');
  await page.waitForFunction(() => window.NDA.ui.view === 'estudio');
  const sd = await page.evaluate(() => { const s = window.NDA.ui.studio; return { a: s.assunto, o: s.obs, g: s.ganchoTexto, gm: s.ganchoModo, f: s.formatoId, ob: s.objetivo, id: s.ideiaId, why: s.why, st: window.NDA.ui.gen.status }; });
  ok(/Você tem esse produto/.test(sd.a) && /Provoca quem usa/.test(sd.a), 'o assunto leva título e resumo');
  ok(/CENA 1 — O GANCHO/.test(sd.o) && /CENA EXTRA/.test(sd.o) && /MATERIAL DA IDEIA/.test(sd.o), 'as observações levam o material inteiro (cenas e falas)');
  ok(sd.g === 'Você tem esse produto? Pode jogar fora!' && sd.gm === 'meu' && sd.f === 'react' && sd.ob === 'compartilhamento', 'gancho, formato e objetivo vão preenchidos');
  ok(sd.st === 'idle' && await page.evaluate(() => window.NDA.st.scripts.length) === scriptsAntes, 'levar pro Estúdio não gera nada');
  ok(await page.locator('.why').count() === 1 && /banco de ideias/.test(await page.locator('.why').textContent()), 'o Estúdio avisa de onde veio');
  ok(!(await page.locator('#btn-gerar').isDisabled()), 'e o botão de rodar já fica liberado');
  ok((await ideias()).find(x => x.id === ed.id).status === 'estudio', 'a ideia vira "No Estúdio"');
  // rodar pelo próprio Estúdio marca como gerada
  await page.click('#btn-gerar');
  await page.waitForFunction(() => window.NDA.ui.gen.status === 'done');
  const gen = (await ideias()).find(x => x.id === ed.id);
  ok(gen.status === 'gerada' && gen.scriptId === await page.evaluate(() => window.NDA.ui.gen.scriptId) && await page.evaluate(() => window.NDA.ui.studio.ideiaId) === null, 'rodando no Estúdio a ideia vira "Roteiro gerado" e guarda o link do roteiro');

  // --- gerar direto ---
  await page.evaluate(() => window.NDA.go('ideias'));
  await page.click('.id-card:has-text("Sua empresa") [data-a="x-id-gerar"]');
  await page.waitForFunction(() => window.NDA.ui.view === 'estudio' && window.NDA.ui.gen.status === 'done');
  const g2 = (await ideias()).find(x => x.titulo.startsWith('Sua empresa'));
  ok(g2.status === 'gerada' && g2.scriptId, '"Gerar agora" leva ao Estúdio, gera e marca a ideia como gerada');
  await page.evaluate(() => window.NDA.go('ideias'));
  await page.click('[data-a="x-id-filtro"][data-f="gerada"]');
  ok(await page.locator('.id-card').count() === 2, 'filtro "Geradas" mostra as 2');
  await page.click('.id-card:has-text("Sua empresa") [data-a="x-id-abrir"]');
  await page.waitForSelector('[data-a="x-id-abrir-script"]');
  ok(true, 'a janela mostra o link pro roteiro gerado');
  await page.evaluate(() => window.NDA.closeModal());
  await page.click('[data-a="x-id-filtro"][data-f="todas"]');

  // --- separar com IA (documento sem marcas) ---
  await importa('sem-marcas.txt');
  ok((await ideias()).filter(x => x.fonte.nome === 'sem-marcas.txt').length === 1, 'sem marcas reconhecíveis, o app guarda como uma ideia só');
  await page.evaluate(() => window.__json.push({ ideias: [{ titulo: 'Bastidor do técnico', inicio: 'Primeira ideia sobre bastidor' }, { titulo: 'Depoimento da padaria', inicio: 'Segunda ideia sobre cliente' }, { titulo: 'Três mitos', inicio: 'Terceira ideia sobre mito' }] }));
  await page.click('[data-a="x-id-lote-ia"]');
  await page.waitForFunction(() => window.NDA.st.ideias.filter(x => x.fonte.nome === 'sem-marcas.txt').length === 3);
  const sep = (await ideias()).filter(x => x.fonte.nome === 'sem-marcas.txt');
  const original = fs.readFileSync(path.join(tmp, 'sem-marcas.txt'), 'utf8');
  ok(sep.map(x => x.titulo).sort().join('|') === 'Bastidor do técnico|Depoimento da padaria|Três mitos' && sep.every(x => original.includes(x.texto)), '"Separar com IA" corta o original em 3, sem mexer numa palavra');
  await page.evaluate(() => window.__json.push({ ideias: [{ titulo: 'x', inicio: 'frase que nao existe no texto' }] }));
  await page.click('[data-a="x-id-lote-ia"]');
  await page.waitForFunction(() => /não achou onde/.test(document.querySelector('#id-drop').textContent));
  ok((await ideias()).filter(x => x.fonte.nome === 'sem-marcas.txt').length === 3, 'se a IA errar o corte, nada é perdido');

  // --- organizar tudo ---
  const semOrg = (await ideias()).filter(x => !x.organizada && x.status !== 'descartada').length;
  ok(/Organizar \d+ com IA/.test(await page.locator('[data-a="x-id-organizar-tudo"]').textContent()), 'botão "Organizar N com IA" aparece pras que faltam (' + semOrg + ')');

  // --- descartar, restaurar, apagar ---
  await page.click('.id-card:has-text("Bastidores da equipe") [data-a="x-id-abrir"]');
  await page.click('.sheet [data-a="x-id-status"][data-v="descartada"]');
  await page.evaluate(() => window.NDA.closeModal()); await page.evaluate(() => window.NDX.refresh());
  ok(await page.locator('.id-card:has-text("Bastidores da equipe")').count() === 0, 'descartada some da lista principal');
  await page.click('[data-a="x-id-filtro"][data-f="descartada"]');
  ok(await page.locator('.id-card:has-text("Bastidores da equipe")').count() === 1, 'mas fica no filtro "Descartadas"');
  await page.click('.id-card:has-text("Bastidores da equipe") [data-a="x-id-abrir"]');
  await page.click('.sheet [data-a="x-id-apagar"]');
  ok(/Confirmar/.test(await page.locator('.sheet [data-a="x-id-apagar"]').textContent()) && (await ideias()).some(x => x.titulo === 'Bastidores da equipe'), 'apagar pede confirmação');
  await page.click('.sheet [data-a="x-id-apagar"]');
  ok(!(await ideias()).some(x => x.titulo === 'Bastidores da equipe'), 'confirmando, apaga');
  await page.click('[data-a="x-id-filtro"][data-f="todas"]');

  // --- Agente guarda ideia ---
  await page.evaluate(() => window.NDA.go('agente'));
  await page.evaluate(() => window.__json.push({ resposta: 'Guardei pra você.', acoes: [{ tipo: 'ideia', titulo: 'Erro do cliente que monta o escritório', texto: 'Mostrar o erro mais comum de quem monta escritório sozinho.' }] }));
  await page.fill('#ag-input', 'Guarda essa ideia pra depois: mostrar o erro mais comum de quem monta escritório sozinho'); await page.click('#ag-enviar');
  await page.waitForSelector('.ag-acao');
  ok(/Ideia pro banco de ideias/.test(await page.locator('.ag-acao').textContent()), 'o Agente propõe um cartão de ideia');
  const antes = (await ideias()).length;
  await page.click('.ag-acao [data-a="x-ag-aplicar"]');
  ok((await ideias()).length === antes + 1 && (await ideias())[0].fonte.tipo === 'agente' && (await ideias())[0].status === 'nova', 'aplicar guarda a ideia (nova, fonte Agente), sem gerar nada');
  await page.click('.ag-acao [data-a="x-ag-desfazer"]');
  ok((await ideias()).length === antes, 'e dá pra desfazer');

  // --- persistência ---
  await page.evaluate(() => window.NDA.go('ideias'));
  const antesRec = (await ideias()).map(x => x.id + ':' + x.status).sort().join();
  await page.reload();
  await page.waitForFunction(() => window.NDA && window.NDA.ui.ai === 'on');
  ok((await ideias()).map(x => x.id + ':' + x.status).sort().join() === antesRec, 'depois de recarregar, o banco de ideias continua igual');

  // --- visual ---
  await page.click('.nav button[data-v="ideias"]'); await page.waitForSelector('.id-card');
  for (const [w, h, tema] of [[1280, 900, 'dark'], [1280, 900, 'light'], [390, 800, 'dark']]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(x => { document.documentElement.setAttribute('data-theme', x); const t = document.querySelector('#toasts'); if (t) t.innerHTML = ''; }, tema);
    await page.waitForTimeout(350);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `sem rolagem lateral em ${w}px ${tema}`);
    await page.screenshot({ path: path.join(__dirname, 'shots', `ideias-${w}-${tema}.png`) });
  }
  await page.setViewportSize({ width: 1280, height: 900 }); await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.click('.id-card >> nth=0 >> [data-a="x-id-abrir"]'); await page.waitForSelector('.sheet #x-ideias-ed-texto'); await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(__dirname, 'shots', 'ideias-janela.png') });
  ok(!erros.length, 'sem erro de console: ' + erros.slice(0, 3).join(' | '));
  } finally { await b.close(); }
})().catch(e => { console.error('FALHA geral:', e); process.exitCode = 1; });
