/* Narrador de Impacto — banco Salvos.
   O botão Salvar do Estúdio guarda uma cópia COMPLETA do que foi feito naquele roteiro: o roteiro inteiro (com gancho,
   alternativos, legenda, edição, valor), a esteira de stories, o carrossel feito a partir dele e a versão de antes do
   último ajuste. A aba Salvos lista tudo, e cada item abre com tudo junto, pronto pra copiar ou reabrir no Estúdio.
   Carrega depois do ig-semana.js e antes do app.js. */
(function () {
  const X = window.NDX;
  if (!X || typeof X.view !== 'function') return;
  const esc = X.esc;
  const ic = (n, c) => X.ic(n, c);
  const A = () => window.NDA;

  X.icons.salvos = '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>';

  const est = () => X.state.salvos = X.state.salvos || { q: '', filtro: 'todos', nota: '' };
  const lista = () => (A().st.salvos || []);
  const dataBR = ts => { if (!ts) return ''; const d = new Date(ts); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); };
  const hash = t => { let h = 5381; t = String(t); for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return String(h); };

  /* ---------- o que entra no salvo ---------- */
  // peças do Kit (carrossel) feitas a partir deste roteiro: cópia, pra o salvo continuar inteiro mesmo se a peça for apagada do Kit
  const pecasDoRoteiro = sid => (A().st.pecas || []).filter(p => p.scriptId === sid)
    .map(p => A().clone({ id: p.id, tipo: p.tipo, titulo: p.titulo, form: p.form || {}, res: p.res, createdAt: p.createdAt, updatedAt: p.updatedAt }));

  function snapshot() {
    const a = A(), G = a.ui.gen, sd = a.ui.studio;
    const s = G.scriptId ? a.scriptById(G.scriptId) : null;
    if (!s || G.exemplo || !s.raw) return null;
    const snap = {
      scriptId: s.id, titulo: s.titulo || 'Roteiro', raw: s.raw, anterior: s.anterior || '', origem: s.origem || 'gerado',
      temaId: s.temaId || null, ganchoId: s.ganchoId || null, ganchoTexto: s.ganchoTexto || '', formatoId: s.formatoId || null,
      colchetes: s.colchetes || [], assunto: s.assunto || '', fato: s.fato || '', fonte: s.fonte || '', objetivo: sd.objetivo || '',
      proximo: s.proximo || '', duracao: s.duracao == null ? null : s.duracao,
      stories: a.clone(G.storiesRes || s.stories || null),
      pecas: pecasDoRoteiro(s.id)
    };
    snap.sig = hash(JSON.stringify([snap.raw, snap.stories, snap.pecas.map(p => [p.id, p.updatedAt || p.createdAt])]));
    return snap;
  }

  /* ---------- botão do Estúdio ---------- */
  function botao(sid) {
    const it = lista().find(x => x.scriptId === sid);
    if (!it) return { txt: 'Salvar', cls: '', icone: 'salvos', dica: 'Guarda o roteiro, as stories e o carrossel feitos aqui no banco Salvos' };
    const snap = snapshot();
    if (snap && snap.sig !== it.sig) return { txt: 'Atualizar salvo', cls: 'primary', icone: 'salvos', dica: 'O roteiro, as stories ou o carrossel mudaram desde que você salvou. Toque pra atualizar o salvo' };
    return { txt: 'Salvo', cls: 'saved', icone: 'check', dica: 'Já está no banco Salvos. Toque pra abrir' };
  }
  function salvarDoEstudio() {
    const a = A();
    const snap = snapshot();
    if (!snap) { a.toast('Gere um roteiro antes de salvar.', 'warn'); return; }
    const antes = lista().find(x => x.scriptId === snap.scriptId);
    if (antes && antes.sig === snap.sig) { abrir(antes.id); return; }
    const it = Object.assign(antes || { id: a.newId('s'), createdAt: Date.now(), nota: '' }, snap, { updatedAt: Date.now() });
    X.salvar('salvos', it);
    const partes = ['roteiro'];
    if (it.stories && it.stories.length) partes.push('esteira de stories');
    if (it.pecas.length) partes.push(it.pecas.length > 1 ? 'carrosséis' : 'carrossel');
    a.toast((antes ? 'Salvo atualizado: ' : 'Salvo no banco: ') + partes.join(', ') + '.', 'good');
    a.renderOut();
    a.renderChrome();
  }
  X.salvos = { botao, salvarDoEstudio, snapshot };

  /* ---------- texto pra copiar ---------- */
  function storiesTxt(R) {
    const E = A().E;
    return (R || []).map((s, i) => {
      const g = s.gancho ? E.gancho(s.gancho) : null;
      return [`Story ${i + 1} · ${s.tipo || ''}`, g && `Gancho: ${g.texto}`, s.fala && `Fala: ${s.fala}`, s.textoNaTela && `Na tela: ${s.textoNaTela}`, s.interacao && `Interação: ${s.interacao}`].filter(Boolean).join('\n');
    }).join('\n\n');
  }
  function pecaTxt(p) {
    const r = p.res || {};
    const L = [`${(p.tipo || 'peça').toUpperCase()}${p.titulo ? ' · ' + p.titulo : ''}`];
    if (Array.isArray(r.slides) && r.slides.length) r.slides.forEach(s => L.push(`Slide ${s.n}: ${s.titulo || ''}${s.texto ? '\n' + s.texto : ''}`));
    if (r.legenda) L.push('LEGENDA', r.legenda);
    if (Array.isArray(r.hashtags) && r.hashtags.length) L.push(r.hashtags.join(' '));
    return L.join('\n\n');
  }
  function tudoTxt(it) {
    const a = A();
    const out = [a.toPlain(it.raw)];
    if (it.stories && it.stories.length) out.push('ESTEIRA DE STORIES → REEL\n' + storiesTxt(it.stories));
    (it.pecas || []).forEach(p => out.push(pecaTxt(p)));
    if (it.nota) out.push('MINHA ANOTAÇÃO\n' + it.nota);
    return out.join('\n\n────────\n\n');
  }

  /* ---------- reabrir no Estúdio ---------- */
  function reabrir(it) {
    const a = A();
    let s = a.scriptById(it.scriptId);
    if (!s) { // o roteiro foi apagado da Biblioteca: refaz a partir do salvo
      s = {
        id: it.scriptId || a.newId('r'), createdAt: it.createdAt || Date.now(), origem: it.origem || 'gerado', status: 'rascunho',
        temaId: it.temaId, ganchoId: it.ganchoId, ganchoTexto: it.ganchoTexto, formatoId: it.formatoId, colchetes: it.colchetes || [],
        assunto: it.assunto, fato: it.fato, fonte: it.fonte, raw: it.raw, titulo: it.titulo, proximo: it.proximo, duracao: it.duracao, metrics: null
      };
      a.st.scripts.unshift(s); a.Store.saveScript(s);
    }
    if (it.stories && it.stories.length && !s.stories) { s.stories = a.clone(it.stories); a.Store.saveScript(s); }
    if (it.objetivo) a.ui.studio.objetivo = it.objetivo;
    a.ui.modal = { type: 'script', id: s.id };
    a.A['script-estudio']();
  }

  /* ---------- tela ---------- */
  const gancho1 = it => { const E = A().E; try { return E.linhas(E.parse(it.raw).ATO1).map(l => E.fala(l).texto)[0] || it.ganchoTexto || ''; } catch (e) { return it.ganchoTexto || ''; } };
  function filtrados() {
    const S = est(), q = (S.q || '').trim().toLowerCase();
    return lista().filter(it => {
      if (S.filtro === 'stories' && !(it.stories && it.stories.length)) return false;
      if (S.filtro === 'carrossel' && !(it.pecas && it.pecas.length)) return false;
      if (!q) return true;
      return [it.titulo, it.assunto, it.nota, gancho1(it)].some(t => String(t || '').toLowerCase().includes(q));
    }).sort((x, y) => (y.updatedAt || y.createdAt || 0) - (x.updatedAt || x.createdAt || 0));
  }
  function cardHTML(it) {
    const a = A(), E = a.E;
    const f = it.formatoId ? E.formato(it.formatoId) : null, t = it.temaId ? E.tema(it.temaId) : null;
    const g = gancho1(it);
    return `<article class="card sv-card" style="--pc:${t && t.pilar ? a.pilarColor(t.pilar) : 'var(--amber)'}">
      <div class="sv-top"><span class="pdot"></span><span>${esc(f ? f.nome : 'Roteiro')}</span><span class="faint">${dataBR(it.updatedAt || it.createdAt)}</span></div>
      <h3>${esc(it.titulo || 'Roteiro')}</h3>
      ${g ? `<p class="sv-g">“${esc(g.length > 150 ? g.slice(0, 149) + '…' : g)}”</p>` : ''}
      <div class="rates">${it.stories && it.stories.length ? `<span class="tag good">${ic('check', 'sm')} ${it.stories.length} stories</span>` : ''}${it.pecas && it.pecas.length ? `<span class="tag good">${ic('carrossel', 'sm')} ${it.pecas.length > 1 ? it.pecas.length + ' carrosséis' : 'Carrossel'}</span>` : ''}${it.nota ? '<span class="tag">Com anotação</span>' : ''}${it.duracao ? `<span class="tag mono">${it.duracao} s</span>` : ''}</div>
      <div class="kit-row sv-ac"><button type="button" class="btn sm primary" data-a="x-sv-abrir" data-id="${it.id}">Abrir</button><button type="button" class="btn sm" data-a="x-sv-estudio" data-id="${it.id}">${ic('estudio', 'sm')} Reabrir no Estúdio</button><button type="button" class="btn sm icon-btn ghost" data-a="x-sv-copiar" data-id="${it.id}" aria-label="Copiar tudo" title="Copiar tudo">${ic('copy', 'sm')}</button></div>
    </article>`;
  }
  function listaHTML() {
    const L = filtrados(), S = est();
    if (!lista().length) return `<div class="kit-empty"><b>Nada salvo ainda.</b><span>No Estúdio, depois de gerar um roteiro, toque em <b>Salvar</b> (ao lado de Fala e Tudo). O salvo guarda o roteiro inteiro, a esteira de stories e o carrossel feitos a partir dele.</span><div class="kit-row"><button type="button" class="btn primary" data-a="x-sv-ir-estudio">${ic('estudio', 'sm')} Ir ao Estúdio</button></div></div>`;
    if (!L.length) return `<div class="kit-empty"><b>Nenhum salvo encontrado.</b><span>${S.q ? 'Tente outra palavra.' : 'Nenhum salvo tem esse item ainda.'}</span></div>`;
    return `<div class="sv-grid">${L.map(cardHTML).join('')}</div>`;
  }
  function pintarLista() { const el = document.getElementById('sv-lista'); if (el) el.innerHTML = listaHTML(); }

  X.view('salvos', {
    nome: 'Salvos', after: 'biblioteca',
    count: () => lista().length || null,
    render() {
      const S = est(), n = lista().length;
      const f = [['todos', 'Todos'], ['stories', 'Com stories'], ['carrossel', 'Com carrossel']];
      return `<div class="vh"><div><div class="eyebrow">Banco de roteiros completos</div><h1>Seus <em>salvos</em></h1>
        <p>Cada item guarda o roteiro inteiro, a esteira de stories e o carrossel feitos a partir dele. Salve pelo botão Salvar do Estúdio e volte aqui quando quiser.</p></div>
        <div class="toolbar"><button type="button" class="btn" data-a="x-sv-ir-estudio">${ic('estudio', 'sm')} Ir ao Estúdio</button></div></div>
      ${n ? `<div class="toolbar sv-tools"><div class="search">${ic('search', 'sm')}<input type="search" id="sv-q" data-bind="x.salvos.q" value="${esc(S.q || '')}" placeholder="Buscar por título, gancho ou anotação" aria-label="Buscar nos salvos"></div>
        <div class="rail" role="group" aria-label="Filtro">${f.map(([k, l]) => `<button type="button" class="chip ${S.filtro === k ? 'on' : ''}" data-a="x-sv-filtro" data-f="${k}">${l}</button>`).join('')}</div></div>` : ''}
      <div id="sv-lista">${listaHTML()}</div>`;
    }
  });
  X.watch((path, val) => {
    if (path === 'salvos.q') pintarLista();
    if (path === 'salvos.nota') { // anotação do item aberto: salva sozinha, meio segundo depois de parar de digitar
      const M = A().ui.modal; if (!M || M.type !== 'salvo') return;
      clearTimeout(salvarNota.t); salvarNota.t = setTimeout(() => salvarNota(M.id, val), 500);
    }
  });
  function salvarNota(id, val) { const it = lista().find(x => x.id === id); if (!it || (it.nota || '') === val) return; it.nota = String(val).slice(0, 2000); X.salvar('salvos', it); }

  /* ---------- janela de um salvo ---------- */
  const secao = (titulo, corpo, extra) => `<section class="sv-sec"><div class="blk-h"><h3>${titulo}</h3>${extra || ''}</div>${corpo}</section>`;
  function pecaHTML(p, i) {
    const r = p.res || {};
    const slides = Array.isArray(r.slides) ? r.slides : [];
    return `<div class="sv-peca"><div class="kit-row"><b class="grow">${esc(p.tipo === 'carrossel' ? 'Carrossel' : p.tipo || 'Peça')} · ${slides.length ? slides.length + ' slides' : esc(p.titulo || '')}</b>
        <button type="button" class="btn xs" data-a="x-sv-copiar-peca" data-i="${i}">${ic('copy', 'sm')} Copiar</button><button type="button" class="btn xs ghost" data-a="x-sv-abrir-peca" data-i="${i}">Abrir no Kit</button></div>
      ${slides.length ? `<ol class="sv-slides">${slides.map(s => `<li><b>${esc(s.titulo || '')}</b>${s.texto ? `<span>${esc(s.texto)}</span>` : ''}</li>`).join('')}</ol>` : ''}
      ${r.legenda ? `<details class="sv-leg"><summary>Legenda do carrossel</summary><pre class="legenda">${esc(r.legenda)}</pre></details>` : ''}</div>`;
  }
  X.modal('salvo', M => {
    const a = A();
    const it = lista().find(x => x.id === M.id);
    if (!it) return a.sheetHead('Salvo') + '<div class="sheet-b"><div class="empty">Este salvo não existe mais.</div></div>';
    const E = a.E, f = it.formatoId ? E.formato(it.formatoId) : null, t = it.temaId ? E.tema(it.temaId) : null;
    const ctx = { temaId: it.temaId, ganchoId: it.ganchoId, formatoId: it.formatoId, colchetes: it.colchetes || [] };
    const tags = [f && f.nome, t && `Tema #${t.id} · ${t.nome}`, it.objetivo && ((a.N.OBJETIVOS || []).find(o => o[0] === it.objetivo) || [])[1], it.duracao && it.duracao + ' s', 'Salvo em ' + dataBR(it.createdAt)].filter(Boolean);
    const arm = M.delArm && Date.now() - M.delArm < 5000;
    return a.sheetHead(esc(it.titulo || 'Roteiro')) + `<div class="sheet-b" style="display:flex; flex-direction:column; gap:20px">
      <div class="rates">${tags.map(x => `<span class="tag">${esc(x)}</span>`).join('')}</div>
      <div class="kit-row">
        <button type="button" class="btn sm primary" data-a="x-sv-copiar" data-id="${it.id}">${ic('copy', 'sm')} Copiar tudo</button>
        <button type="button" class="btn sm" data-a="x-sv-copiar-fala" data-id="${it.id}">${ic('copy', 'sm')} Só a fala</button>
        <button type="button" class="btn sm" data-a="x-sv-estudio" data-id="${it.id}">${ic('estudio', 'sm')} Reabrir no Estúdio</button>
        <span class="grow"></span>
        <button type="button" class="btn sm ${arm ? 'danger' : 'ghost'}" data-a="x-sv-apagar" data-id="${it.id}">${ic('trash', 'sm')} ${arm ? 'Confirmar: apagar' : 'Apagar'}</button>
      </div>
      ${secao('Roteiro', a.roteiroHTML(it.raw, ctx, { checks: true, where: 'modal' }))}
      ${it.stories && it.stories.length ? secao('Esteira Stories → Reel', a.storiesHTML(it.stories), `<button type="button" class="btn xs" data-a="x-sv-copiar-stories" data-id="${it.id}">${ic('copy', 'sm')} Copiar</button>`) : ''}
      ${it.pecas && it.pecas.length ? secao('Carrossel feito a partir deste roteiro', it.pecas.map(pecaHTML).join('')) : ''}
      ${it.anterior ? `<details class="card sv-ant"><summary>Versão de antes do último ajuste</summary><pre class="legenda">${esc(a.toPlain(it.anterior))}</pre><div class="kit-row"><button type="button" class="btn xs" data-a="x-sv-copiar-anterior" data-id="${it.id}">${ic('copy', 'sm')} Copiar a versão antiga</button></div></details>` : ''}
      ${secao('Sua anotação', `<label class="field"><span class="sr">Anotação</span><textarea id="sv-nota" data-bind="x.salvos.nota" rows="3" maxlength="2000" placeholder="Ex.: postar na terça, às 19h. Trocar o CTA se o cliente X aprovar.">${esc(it.nota || '')}</textarea><small>Salva sozinha.</small></label>`)}
    </div>`;
  }, { wide: true });

  /* ---------- ações ---------- */
  function abrir(id) {
    const a = A(), it = lista().find(x => x.id === id); if (!it) return;
    est().nota = it.nota || '';
    if (a.ui.view !== 'salvos') a.go('salvos');
    a.ui.modal = { type: 'salvo', id }; a.renderModal();
  }
  const achar = id => lista().find(x => x.id === id);
  X.action('x-sv-abrir', el => abrir(el.dataset.id));
  X.action('x-sv-estudio', el => { const it = achar(el.dataset.id); if (it) reabrir(it); });
  X.action('x-sv-copiar', el => { const it = achar(el.dataset.id); if (it) A().copy(tudoTxt(it), 'Roteiro completo'); });
  X.action('x-sv-copiar-fala', el => { const it = achar(el.dataset.id); if (it) A().copy(A().falaPlain(it.raw), 'Fala'); });
  X.action('x-sv-copiar-stories', el => { const it = achar(el.dataset.id); if (it && it.stories) A().copy(storiesTxt(it.stories), 'Stories'); });
  X.action('x-sv-copiar-anterior', el => { const it = achar(el.dataset.id); if (it && it.anterior) A().copy(A().toPlain(it.anterior), 'Versão antiga'); });
  X.action('x-sv-copiar-peca', el => { const M = A().ui.modal, it = M && achar(M.id), p = it && it.pecas[Number(el.dataset.i)]; if (p) A().copy(pecaTxt(p), 'Carrossel'); });
  X.action('x-sv-abrir-peca', el => {
    const M = A().ui.modal, it = M && achar(M.id), p = it && it.pecas[Number(el.dataset.i)]; if (!p) return;
    X.abrirFerramenta(p.tipo, Object.assign({ base: '', origem: '' }, p.form || {}, { res: A().clone(p.res), salvoId: p.id, err: '', scriptId: it.scriptId }));
  });
  X.action('x-sv-filtro', el => { est().filtro = el.dataset.f; X.refresh(); });
  X.action('x-sv-ir-estudio', () => A().go('estudio'));
  X.action('x-sv-apagar', el => {
    const a = A(), M = a.ui.modal; if (!M || M.type !== 'salvo') return;
    if (!(M.delArm && Date.now() - M.delArm < 5000)) { M.delArm = Date.now(); a.renderModal(); return; }
    X.apagar('salvos', el.dataset.id);
    a.closeModal(); a.renderChrome();
    if (a.ui.view === 'salvos') X.refresh();
    a.renderOut();
    a.toast('Salvo apagado. O roteiro continua na Biblioteca.');
  });

  X.css(`
.sv-tools{margin-bottom:6px; align-items:flex-start}
.sv-grid{display:grid; grid-template-columns:repeat(auto-fill, minmax(300px,1fr)); gap:14px}
.sv-card{padding:18px; display:flex; flex-direction:column; gap:10px; box-shadow:inset 0 3px 0 var(--pc, var(--amber)); min-width:0}
.sv-card h3{margin:0; font-size:19px; line-height:1.25; overflow-wrap:anywhere}
.sv-top{display:flex; align-items:center; gap:8px; font-size:12.5px; color:var(--ink2)}
.sv-top .faint{margin-left:auto}
.sv-top .pdot{background:var(--pc, var(--amber))}
.sv-g{margin:0; color:var(--ink2); font-size:14px; line-height:1.45; font-style:italic}
.sv-ac{margin-top:auto; padding-top:4px}
.sv-sec{display:flex; flex-direction:column; gap:10px}
.sv-sec .blk-h{margin-bottom:0}
.sv-peca{border:1px solid var(--line2); background:var(--bg2); border-radius:14px; padding:14px; display:flex; flex-direction:column; gap:10px; margin-bottom:10px}
.sv-slides{margin:0; padding-left:22px; display:flex; flex-direction:column; gap:8px; font-size:14px}
.sv-slides li span{display:block; color:var(--ink2); margin-top:2px}
.sv-leg summary,.sv-ant summary{cursor:pointer; font-weight:600; font-size:14px}
.sv-ant{padding:14px 16px}
.sv-ant .legenda,.sv-leg .legenda{margin-top:10px}
.btn.saved{color:var(--good); border-color:var(--good)}
`);
})();
