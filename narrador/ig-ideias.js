/* Narrador de Impacto — aba Ideias.
   Um lugar pra jogar ideias soltas e documentos (PDF, Word, TXT, MD) sem gerar nada: o app separa o documento em ideias,
   arquiva cada uma com o texto original intacto, e você decide depois: levar pro Estúdio pra ajustar, gerar o roteiro
   direto, descartar. A IA só entra se você pedir (Organizar, Separar com IA). Carrega depois do ig-agente.js. */
(function () {
  const X = window.NDX;
  if (!X || typeof X.view !== 'function') return;
  const esc = X.esc;
  const ic = (n, c) => X.ic(n, c);
  const A = () => window.NDA;

  X.icons.ideias = '<path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2V17h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2z"/>';

  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const MAX_ARQUIVO = 25 * 1024 * 1024, MAX_TEXTO = 300000;
  const STATUS = { nova: ['Nova', 'amber'], estudio: ['No Estúdio', ''], gerada: ['Roteiro gerado', 'good'], descartada: ['Descartada', ''] };

  const est = () => X.state.ideias = X.state.ideias || { q: '', filtro: 'todas', texto: '', titulo: '', busy: '', err: '', lote: null, ed: {}, organizando: '' };
  const lista = () => (A().st.ideias || []);
  const dataBR = ts => { if (!ts) return ''; const d = new Date(ts); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); };
  const curto = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

  /* =====================================================================
     LER ARQUIVOS (tudo no navegador, nada sobe pra servidor)
     ===================================================================== */
  function carregarPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = PDFJS; s.onload = () => { try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; ok(window.pdfjsLib); } catch (e) { no(e); } };
      s.onerror = () => no(new Error('pdfjs'));
      document.head.appendChild(s);
    });
  }
  async function lerPdf(file) {
    const pdfjs = await carregarPdfJs();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, disableFontFace: true }).promise;
    const paginas = [];
    for (let i = 1; i <= Math.min(doc.numPages, 80); i++) {
      const tc = await (await doc.getPage(i)).getTextContent();
      const linhas = []; let atual = '', y = null, ultY = null, fimX = 0;
      const fecha = () => { if (atual.trim()) linhas.push(atual.replace(/\s+$/, '')); atual = ''; };
      tc.items.forEach(it => {
        if (typeof it.str !== 'string') return;
        const yy = it.transform[5], alt = it.height || 10;
        if (y === null || Math.abs(yy - y) > Math.max(2, alt * 0.35)) {
          fecha();
          if (ultY !== null && Math.abs(ultY - yy) > alt * 1.9 && linhas.length && linhas[linhas.length - 1] !== '') linhas.push(''); // espaço maior entre linhas = parágrafo novo
          y = yy; ultY = yy; fimX = 0;
        }
        const x = it.transform[4];
        if (atual && x - fimX > 1.2 && !/\s$/.test(atual) && !/^\s/.test(it.str)) atual += ' ';
        atual += it.str.replace(/[\uF000-\uF8FF]/g, '•'); fimX = x + (it.width || 0); // marcador de lista do PDF (fonte Symbol) vira •
      });
      fecha();
      paginas.push(linhas.join('\n'));
    }
    return paginas.join('\n\n');
  }
  // .docx é um zip: acha word/document.xml e abre com o DecompressionStream do navegador (sem biblioteca)
  async function lerDocx(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder();
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('docx');
    const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
    for (let k = 0; k < n && dv.getUint32(p, true) === 0x02014b50; k++) {
      const metodo = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      if (dec.decode(u8.subarray(p + 46, p + 46 + nl)) === 'word/document.xml') {
        const ini = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
        let dados = u8.subarray(ini, ini + csz);
        if (metodo === 8) dados = new Uint8Array(await new Response(new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
        else if (metodo !== 0) throw new Error('docx');
        return xmlParaTexto(dec.decode(dados));
      }
      p += 46 + nl + el + cl;
    }
    throw new Error('docx');
  }
  function xmlParaTexto(xml) {
    const ent = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
    return (xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) || []).map(par => {
      const marca = /<w:numPr>/.test(par) ? '• ' : '';
      const t = par.replace(/<w:tab\/>/g, '\t').replace(/<w:(?:br|cr)\b[^>]*\/>/g, '\n').replace(/<[^>]+>/g, '').replace(/&(?:amp|lt|gt|quot|apos);/g, m => ent[m]);
      return t.trim() ? marca + t : '';
    }).join('\n');
  }
  async function lerArquivo(f) {
    if (f.size > MAX_ARQUIVO) throw { msg: `“${f.name}” passa de 25 MB. Divida o documento ou cole o texto.` };
    const nome = f.name.toLowerCase();
    let texto = '', tipo = 'texto';
    try {
      if (/\.pdf$/.test(nome) || f.type === 'application/pdf') { tipo = 'pdf'; texto = await lerPdf(f); }
      else if (/\.docx$/.test(nome)) { tipo = 'docx'; texto = await lerDocx(await f.arrayBuffer()); }
      else if (/\.(txt|md|markdown|csv|text)$/.test(nome) || /^text\//.test(f.type)) texto = await f.text();
      else throw { msg: `Não leio o formato de “${f.name}”. Use PDF, Word (.docx), TXT ou MD, ou cole o texto.` };
    } catch (e) {
      if (e && e.msg) throw e;
      throw { msg: tipo === 'pdf' ? `Não consegui abrir o PDF “${f.name}” aqui. Cole o texto ou tente outro arquivo.` : `Não consegui ler “${f.name}”. Cole o texto ou tente outro arquivo.` };
    }
    texto = texto.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim().slice(0, MAX_TEXTO);
    if (texto.length < 15) throw { msg: `Não achei texto em “${f.name}”. Se for um PDF escaneado (foto), cole o texto ou digite a ideia.` };
    return { nome: f.name, tipo, texto };
  }

  /* =====================================================================
     SEPARAR O DOCUMENTO EM IDEIAS (sem IA)
     ===================================================================== */
  const PALAVRA = /^\s*(roteiro|ideia|v[íi]deo|reel|post|carrossel)\b/i;
  function ehTitulo(l) {
    l = l.trim();
    if (!l || l.length > 170 || !PALAVRA.test(l)) return false;
    return /[—–]/.test(l) || /^\S+\s*(?:n[ºo°]\s*)?\d+\s*[ºª°]?\s*[:.)\-—–]/i.test(l);
  }
  // siglas e marcas (WQ, PRIME): palavra em CAIXA ALTA SOZINHA no meio de texto normal. Ficam de fora os títulos, as linhas
  // inteiras em caixa alta, as sequências de palavras em caixa alta (texto na tela) e quem fala ("JEFFERSON:").
  function maiusculas(linhas) {
    const s = new Set(), tok = /[A-Za-zÀ-ÿ]+/g;
    linhas.forEach(l => {
      if (ehTitulo(l)) return;
      const letras = l.replace(/[^A-Za-zÀ-ÿ]/g, '');
      if (letras && letras.replace(/[^A-ZÀ-Ý]/g, '').length / letras.length >= 0.6) return;
      const ts = []; let m; tok.lastIndex = 0;
      while ((m = tok.exec(l))) ts.push({ w: m[0], fim: m.index + m[0].length });
      const caixaAlta = w => w.length > 1 && w === w.toUpperCase();
      ts.forEach((t, i) => {
        if (!caixaAlta(t.w) || t.w.length > 6 || l[t.fim] === ':') return;
        if ((ts[i - 1] && caixaAlta(ts[i - 1].w)) || (ts[i + 1] && caixaAlta(ts[i + 1].w))) return;
        s.add(t.w);
      });
    });
    return s;
  }
  function suavizar(t, siglas) {
    const letras = t.replace(/[^A-Za-zÀ-ÿ]/g, '');
    if (letras.length < 6 || letras.replace(/[^A-ZÀ-Ý]/g, '').length / letras.length < 0.8) return t;
    const baixo = t.toLowerCase().replace(/(?<![A-Za-zÀ-ÿ])[a-zà-ÿ]{2,8}(?![A-Za-zÀ-ÿ])/g, w => (siglas.has(w.toUpperCase()) ? w.toUpperCase() : w));
    return baixo.replace(/(^|[.!?]\s+)([a-zà-ÿ])/g, (m, x, y) => x + y.toUpperCase());
  }
  function limparTitulo(l, siglas) {
    let t = String(l || '').trim().replace(/\s{2,}/g, ' ');
    t = t.replace(/^(roteiro|ideia|v[íi]deo|reel|post|carrossel)\b[^—–:\-\d]{0,24}?(?:n[ºo°]\s*)?\d*\s*[ºª°]?\s*[—–:\-.)]+\s*/i, '');
    t = t.replace(/\s*[-—–]{2,}.*$/, '').replace(/\s+\d+\s*[ºª°]?\s*ideia\s*$/i, '').replace(/[\s—–\-:]+$/, '');
    t = suavizar(t, siglas || new Set());
    return curto(t.charAt(0).toUpperCase() + t.slice(1), 110) || 'Ideia sem título';
  }
  function separar(texto) {
    const linhas = texto.split('\n');
    const siglas = maiusculas(linhas);
    const idx = []; linhas.forEach((l, i) => { if (ehTitulo(l)) idx.push(i); });
    if (idx.length < 2) {
      const primeira = linhas.find(l => l.trim()) || '';
      return [{ titulo: limparTitulo(ehTitulo(primeira) ? primeira : curto(primeira, 90), siglas), texto: texto.trim() }];
    }
    return idx.map((ini, k) => ({ titulo: limparTitulo(linhas[ini], siglas), texto: linhas.slice(ini, k + 1 < idx.length ? idx[k + 1] : linhas.length).join('\n').trim() }));
  }
  function metaDe(texto) {
    const cenas = (texto.match(/^[^A-Za-zÀ-ÿ0-9\n]*CENA\b/gim) || []).length;
    let duracao = '';
    const m = texto.match(/dura[çc][ãa]o(?:\s+estimada)?\s*:?\s*(\d+)\s*(?:[–\-]|a)\s*(\d+)\s*s/i);
    if (m) duracao = `${m[1]}–${m[2]} s`;
    else { let max = 0; (texto.match(/\(\s*\d+\s*[–\-]\s*(\d+)\s*s\s*\)/g) || []).forEach(x => { const n = Number((x.match(/[–\-]\s*(\d+)/) || [])[1]); if (n > max) max = n; }); if (max) duracao = `≈ ${max} s`; }
    return { cenas, duracao };
  }
  function ganchoDe(texto) { // primeira fala entre aspas
    const m = texto.match(/"([^"\n]{8,200})"/) || texto.match(/“([^”\n]{8,200})”/);
    return m ? m[1].trim() : '';
  }

  /* =====================================================================
     BANCO DE IDEIAS
     ===================================================================== */
  function criar(o) {
    const a = A();
    const texto = String(o.texto || '').trim().slice(0, 40000);
    if (!texto) return null;
    const it = {
      id: a.newId('i'), createdAt: o.createdAt || Date.now(), updatedAt: Date.now(),
      titulo: curto(o.titulo, 110) || 'Ideia sem título', texto,
      resumo: o.resumo || '', gancho: o.gancho || ganchoDe(texto), formatoId: o.formatoId || '', objetivo: o.objetivo || '', tags: o.tags || [],
      meta: metaDe(texto), status: 'nova', fonte: o.fonte || { tipo: 'colado', nome: '' }, scriptId: '', nota: '', organizada: !!o.organizada
    };
    X.salvar('ideias', it);
    return it;
  }
  function gerou(id, scriptId) {
    const it = lista().find(x => x.id === id); if (!it) return;
    it.status = 'gerada'; it.scriptId = scriptId; it.updatedAt = Date.now(); X.salvar('ideias', it);
  }
  X.ideias = { criar, gerou };

  /* =====================================================================
     IMPORTAR
     ===================================================================== */
  function guardarPartes(partes, fonte) {
    const t0 = Date.now(), ids = [];
    partes.forEach((p, i) => { const it = criar({ titulo: p.titulo, texto: p.texto, fonte, createdAt: t0 + (partes.length - i) }); if (it) ids.push(it.id); }); // a 1ª do documento fica no topo
    return ids;
  }
  async function importar(arquivos) {
    const S = est(), a = A();
    S.err = '';
    let total = 0, ultimo = null;
    for (const f of arquivos) {
      S.busy = `Lendo ${f.name}…`; X.refresh();
      try {
        const r = await lerArquivo(f);
        const partes = separar(r.texto);
        const ids = guardarPartes(partes, { tipo: r.tipo, nome: r.nome });
        total += ids.length; ultimo = { ids, nome: r.nome, texto: r.texto };
      } catch (e) { S.err = (e && e.msg) || 'Não consegui ler esse arquivo.'; }
    }
    S.busy = '';
    if (ultimo) { S.lote = ultimo; a.toast(`${total} ideia${total === 1 ? '' : 's'} guardada${total === 1 ? '' : 's'}. Nada foi gerado.`, 'good'); }
    a.renderChrome(); X.refresh();
  }
  function guardarTexto() {
    const S = est(), a = A();
    const texto = String(S.texto || '').trim();
    if (!texto) return;
    const titulo = String(S.titulo || '').trim();
    const partes = titulo ? [{ titulo, texto }] : separar(texto);
    const ids = guardarPartes(partes, { tipo: 'colado', nome: '' });
    S.lote = ids.length > 1 ? { ids, nome: 'Texto colado', texto } : null;
    S.texto = ''; S.titulo = ''; S.err = '';
    a.toast(ids.length > 1 ? `${ids.length} ideias guardadas. Nada foi gerado.` : 'Ideia guardada. Nada foi gerado.', 'good');
    a.renderChrome(); X.refresh();
  }

  /* ---------- IA: só quando você pede ---------- */
  function fatiar(texto, partes) { // corta o texto original em cada "inicio" achado, sem mexer numa palavra
    const pos = []; let de = 0;
    for (const p of partes) {
      const pal = String(p.inicio || '').split(/\s+/).filter(Boolean).slice(0, 10);
      if (!pal.length) return null;
      const re = new RegExp(pal.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'i');
      const m = re.exec(texto.slice(de));
      if (!m) return null;
      pos.push(de + m.index); de = de + m.index + 1;
    }
    return partes.map((p, i) => ({ titulo: p.titulo, texto: texto.slice(i === 0 ? Math.min(pos[0], 0) : pos[i], i + 1 < pos.length ? pos[i + 1] : texto.length).trim() }));
  }
  async function separarComIA() {
    const S = est(), a = A(), L = S.lote;
    if (!L || S.busy || !X.prontoIA()) return;
    S.busy = 'A IA está separando o documento em ideias…'; S.err = ''; X.refresh();
    try {
      const r = await X.ia(`O texto abaixo é um documento do criador com VÁRIAS ideias de vídeo (cada ideia pode ser um roteiro inteiro). Separe em ideias, na ordem, sem pular nenhum pedaço e sem inventar.
Responda só com JSON: {"ideias": [{"titulo": "título curto da ideia, em português", "inicio": "as primeiras 6 a 10 palavras onde essa ideia COMEÇA, copiadas exatamente como estão no texto"}]}
Se for uma ideia só, devolva uma.
TEXTO:
"""
${L.texto.slice(0, 60000)}
"""`, { tier: 'default' });
      const arr = X.arr(r && r.ideias, 40, y => (y && typeof y === 'object' && X.str(y.inicio) ? { titulo: X.str(y.titulo, 110), inicio: X.str(y.inicio, 200) } : null));
      const partes = arr.length ? fatiar(L.texto, arr) : null;
      if (!partes || partes.some(p => !p.texto)) throw { msg: 'A IA não achou onde cada ideia começa neste texto. As ideias separadas pelo app foram mantidas.' };
      L.ids.forEach(id => X.apagar('ideias', id));
      const ids = guardarPartes(partes, (lista().find(x => x.id === L.ids[0]) || {}).fonte || { tipo: 'texto', nome: L.nome });
      S.lote = Object.assign({}, L, { ids });
      a.toast(`${ids.length} ideia${ids.length === 1 ? '' : 's'} depois de separar com IA.`, 'good');
    } catch (e) { S.err = (e && e.msg) || 'Não deu pra separar agora.'; }
    S.busy = ''; a.renderChrome(); X.refresh();
  }
  async function organizar(ids) {
    const S = est(), a = A(), E = a.E, N = a.N;
    const alvo = ids.map(id => lista().find(x => x.id === id)).filter(Boolean);
    if (!alvo.length || S.organizando || !X.prontoIA()) return;
    S.err = '';
    const formatos = N.FORMATOS.map(f => `${f.id} = ${f.nome}: ${f.serve}`).join('\n'), objetivos = (N.OBJETIVOS || []).map(o => `${o[0]} = ${o[1]}`).join(' · ');
    let feitas = 0;
    try {
      for (let i = 0; i < alvo.length; i += 6) {
        const lote = alvo.slice(i, i + 6);
        S.organizando = `Organizando ${Math.min(i + 6, alvo.length)} de ${alvo.length}…`; X.refresh();
        const r = await X.ia(`Você organiza o banco de ideias de vídeo de um criador de conteúdo. Para cada ideia abaixo, devolva em português do Brasil, SEM inventar nada que não esteja no texto:
- resumo: do que a ideia trata e qual é o ângulo, em até 160 caracteres
- gancho: a primeira fala ou frase de abertura, copiada exatamente do texto (ou "" se não houver)
- formato: o id do formato que mais combina (ou "")
- objetivo: o id do objetivo que mais combina (ou "")
- tags: de 2 a 4 palavras-chave curtas
FORMATOS:
${formatos}
OBJETIVOS: ${objetivos}

${lote.map((it, k) => `[${k + 1}] ${it.titulo}\n${it.texto.slice(0, 1800)}`).join('\n\n———\n\n')}

Responda só com JSON: {"ideias": [{"i": 1, "resumo": "", "gancho": "", "formato": "", "objetivo": "", "tags": []}]}`, { tier: 'default' });
        (Array.isArray(r && r.ideias) ? r.ideias : []).forEach(o => {
          const it = lote[Number(o && o.i) - 1]; if (!it) return;
          const resumo = X.str(o.resumo, 200), gancho = X.str(o.gancho, 220), tags = X.arr(o.tags, 4, t => X.str(t, 24));
          if (resumo) it.resumo = resumo;
          if (gancho && it.texto.toLowerCase().includes(gancho.toLowerCase().slice(0, 30))) it.gancho = gancho;
          if (o.formato && E.formato(String(o.formato))) it.formatoId = String(o.formato);
          if (o.objetivo && (N.OBJETIVOS || []).some(x => x[0] === o.objetivo)) it.objetivo = o.objetivo;
          if (tags.length) it.tags = tags;
          it.organizada = true; it.updatedAt = Date.now(); X.salvar('ideias', it); feitas++;
        });
      }
      a.toast(`${feitas} ideia${feitas === 1 ? '' : 's'} organizada${feitas === 1 ? '' : 's'}.`, 'good');
    } catch (e) { S.err = (e && e.msg) || 'Não deu pra organizar agora.'; }
    S.organizando = ''; X.refresh();
  }

  /* =====================================================================
     LEVAR PRO ESTÚDIO / GERAR
     ===================================================================== */
  function paraEstudio(it, gerarAgora) {
    const a = A(), sd = a.ui.studio, E = a.E, N = a.N;
    const gancho = String(it.gancho || ganchoDe(it.texto) || '').trim();
    sd.mode = 'criar'; sd.ideiaId = it.id;
    sd.assunto = [it.titulo, it.resumo].filter(Boolean).join('. ').slice(0, 600);
    sd.obs = ('MATERIAL DA IDEIA (escrito pelo criador): aproveite as cenas, as falas e o estilo dele, mas entregue no formato do método.\n\n' + it.texto).slice(0, 6500);
    sd.ganchoModo = 'meu'; sd.ganchoId = null; sd.ganchoTravado = false; sd.colchetes = [];
    sd.ganchoTexto = (gancho.length >= 5 ? gancho : it.titulo).slice(0, 300);
    if (it.formatoId && E.formato(it.formatoId)) sd.formatoId = it.formatoId;
    if (it.objetivo && (N.OBJETIVOS || []).some(o => o[0] === it.objetivo)) sd.objetivo = it.objetivo;
    sd.why = `Veio da ideia “${curto(it.titulo, 70)}” do seu banco de ideias. O material inteiro foi para as observações: ajuste o que quiser antes de rodar.`;
    if (it.status === 'nova' || it.status === 'descartada') { it.status = 'estudio'; it.updatedAt = Date.now(); X.salvar('ideias', it); }
    a.ui.modal = null;
    a.go('estudio');
    a.renderChrome();
    if (gerarAgora) a.A.gerar();
  }

  /* =====================================================================
     TELA
     ===================================================================== */
  function filtradas() {
    const S = est(), q = (S.q || '').trim().toLowerCase();
    return lista().filter(it => {
      if (S.filtro === 'todas' ? it.status === 'descartada' : S.filtro !== it.status) return false;
      if (!q) return true;
      return [it.titulo, it.resumo, it.gancho, it.texto, it.nota, (it.tags || []).join(' '), it.fonte && it.fonte.nome].some(t => String(t || '').toLowerCase().includes(q));
    }).sort((x, y) => (y.createdAt || 0) - (x.createdAt || 0));
  }
  function cardHTML(it) {
    const E = A().E, [rot, cls] = STATUS[it.status] || STATUS.nova;
    const f = it.formatoId && E.formato(it.formatoId);
    const trecho = it.gancho ? `“${curto(it.gancho, 150)}”` : curto(it.texto.replace(/^.*\n/, ''), 150);
    const m = it.meta || {};
    return `<article class="card id-card ${it.status}">
      <div class="id-top"><span class="tag ${cls}">${rot}</span>${it.fonte && it.fonte.nome ? `<span class="faint id-fonte" title="${esc(it.fonte.nome)}">${esc(curto(it.fonte.nome, 28))}</span>` : ''}<span class="faint" style="margin-left:auto">${dataBR(it.createdAt)}</span></div>
      <h3>${esc(it.titulo)}</h3>
      ${it.resumo ? `<p class="id-r">${esc(it.resumo)}</p>` : ''}
      <p class="id-g">${esc(trecho)}</p>
      <div class="rates">${m.cenas ? `<span class="tag mono">${m.cenas} cenas</span>` : ''}${m.duracao ? `<span class="tag mono">${esc(m.duracao)}</span>` : ''}${f ? `<span class="tag">${esc(f.nome)}</span>` : ''}${(it.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
      <div class="kit-row id-ac"><button type="button" class="btn sm primary" data-a="x-id-estudio" data-id="${it.id}">${ic('estudio', 'sm')} Levar pro Estúdio</button><button type="button" class="btn sm" data-a="x-id-abrir" data-id="${it.id}">Abrir</button><button type="button" class="btn sm ghost" data-a="x-id-gerar" data-id="${it.id}" title="Leva pro Estúdio e já gera o roteiro">${ic('spark', 'sm')} Gerar agora</button></div>
    </article>`;
  }
  function listaHTML() {
    const L = filtradas(), S = est();
    if (!lista().length) return `<div class="kit-empty"><b>Nenhuma ideia guardada ainda.</b><span>Cole uma ideia ou jogue um documento acima. O app separa em ideias, guarda cada uma com o texto original e não gera nada até você mandar.</span></div>`;
    if (!L.length) return `<div class="kit-empty"><b>Nada por aqui.</b><span>${S.q ? 'Nenhuma ideia tem essa palavra.' : 'Nenhuma ideia neste filtro.'}</span></div>`;
    return `<div class="id-grid">${L.map(cardHTML).join('')}</div>`;
  }
  const pintarLista = () => { const el = document.getElementById('id-lista'); if (el) el.innerHTML = listaHTML(); };
  function loteHTML(S) {
    const L = S.lote; if (!L) return '';
    const vivos = L.ids.filter(id => lista().some(x => x.id === id));
    if (!vivos.length) return '';
    return `<div class="card id-lote"><div class="kit-row"><b class="grow">${vivos.length} ideia${vivos.length === 1 ? '' : 's'} guardada${vivos.length === 1 ? '' : 's'} de “${esc(curto(L.nome, 50))}”. Nada foi gerado.</b><button type="button" class="btn xs ghost" data-a="x-id-lote-fechar" aria-label="Fechar aviso">${ic('x', 'sm')}</button></div>
      <p class="kit-hint">Não separou como você esperava?</p>
      <div class="kit-row"><button type="button" class="btn xs" data-a="x-id-lote-juntar">Juntar numa ideia só</button>${X.prontoIA() ? `<button type="button" class="btn xs" data-a="x-id-lote-ia" ${S.busy ? 'disabled' : ''}>${ic('spark', 'sm')} Separar com IA</button>` : ''}<button type="button" class="btn xs ghost danger" data-a="x-id-lote-desfazer">Desfazer a importação</button></div></div>`;
  }
  X.view('ideias', {
    nome: 'Ideias', after: 'estudio',
    count: () => lista().filter(x => x.status !== 'descartada').length || null,
    render() {
      const S = est(), L = lista();
      const cont = k => k === 'todas' ? L.filter(x => x.status !== 'descartada').length : L.filter(x => x.status === k).length;
      const fil = [['todas', 'Todas'], ['nova', 'Novas'], ['estudio', 'No Estúdio'], ['gerada', 'Geradas'], ['descartada', 'Descartadas']];
      const semOrg = L.filter(x => !x.organizada && x.status !== 'descartada');
      return `<div class="vh"><div><div class="eyebrow">Banco de ideias · nada é gerado sozinho</div><h1>Suas <em>ideias</em></h1>
        <p>Cole uma ideia ou jogue um documento (PDF, Word, TXT). O app separa em ideias e guarda cada uma com o texto original. Depois você leva pro Estúdio pra ajustar, ou gera direto.</p></div></div>
      <div class="card id-add" id="id-drop">
        <label class="field"><span class="sr">Ideia ou texto</span><textarea id="id-texto" data-bind="x.ideias.texto" rows="4" placeholder="Cole aqui uma ideia, um roteiro ou um texto com várias ideias (tipo “Roteiro 1 — …”, “Roteiro 2 — …”). Ou arraste um documento pra cá.">${esc(S.texto)}</textarea></label>
        <div class="kit-row">
          <input type="text" id="id-titulo" data-bind="x.ideias.titulo" value="${esc(S.titulo)}" placeholder="Título (opcional: sem título o app separa e nomeia)" aria-label="Título da ideia" style="flex:1 1 220px; min-width:0">
          <button type="button" class="btn primary" data-a="x-id-guardar" ${S.busy ? 'disabled' : ''}>${ic('plus', 'sm')} Guardar</button>
          <label class="btn" for="id-arquivo">${ic('upload', 'sm')} Escolher documento</label>
          <input type="file" id="id-arquivo" accept=".pdf,.docx,.txt,.md,.markdown,.csv,application/pdf,text/plain" multiple hidden>
        </div>
        <p class="kit-hint">PDF, Word (.docx), TXT ou MD, até 25 MB. Tudo é lido no seu navegador.</p>
        ${S.busy ? `<div class="thinking" style="padding:12px 2px"><div class="scan"></div><div class="tip">${esc(S.busy)}</div></div>` : ''}
        ${S.err ? `<div class="errnote warn" style="margin:0">${ic('alert', 'sm')}<span>${esc(S.err)}</span></div>` : ''}
      </div>
      ${loteHTML(S)}
      ${L.length ? `<div class="toolbar id-tools"><div class="search">${ic('search', 'sm')}<input type="search" id="id-q" data-bind="x.ideias.q" value="${esc(S.q)}" placeholder="Buscar nas ideias" aria-label="Buscar nas ideias"></div>
        <div class="rail" role="group" aria-label="Filtro">${fil.map(([k, l]) => `<button type="button" class="chip ${S.filtro === k ? 'on' : ''}" data-a="x-id-filtro" data-f="${k}">${l}<span class="n">${cont(k)}</span></button>`).join('')}</div>
        ${semOrg.length && X.prontoIA() ? `<button type="button" class="btn sm" data-a="x-id-organizar-tudo" ${S.organizando ? 'disabled' : ''}>${ic('spark', 'sm')} ${S.organizando || `Organizar ${semOrg.length} com IA`}</button>` : ''}</div>` : ''}
      <div id="id-lista">${listaHTML()}</div>`;
    }
  });

  /* ---------- janela de uma ideia ---------- */
  const CAMPOS_ED = ['titulo', 'resumo', 'gancho', 'formatoId', 'objetivo', 'texto', 'nota'];
  let agenda = 0;
  function salvarEdicao() {
    const M = A().ui.modal; if (!M || M.type !== 'ideia') return;
    const it = lista().find(x => x.id === M.id); if (!it) return;
    const e = est().ed;
    CAMPOS_ED.forEach(k => { if (e[k] != null) it[k] = String(e[k]); });
    it.titulo = curto(it.titulo, 110) || 'Ideia sem título';
    it.meta = metaDe(it.texto); it.updatedAt = Date.now();
    X.salvar('ideias', it);
  }
  X.watch(path => {
    if (path === 'ideias.q') pintarLista();
    if (path.startsWith('ideias.ed.')) { clearTimeout(agenda); agenda = setTimeout(salvarEdicao, 500); }
  });
  X.modal('ideia', M => {
    const a = A(), S = est();
    const it = lista().find(x => x.id === M.id);
    if (!it) return a.sheetHead('Ideia') + '<div class="sheet-b"><div class="empty">Esta ideia não existe mais.</div></div>';
    const E = a.E, N = a.N, [rot, cls] = STATUS[it.status] || STATUS.nova;
    const m = it.meta || {}, arm = M.delArm && Date.now() - M.delArm < 5000;
    const sc = it.scriptId ? a.scriptById(it.scriptId) : null;
    const campo = (path, label, tipo, extra) => X.h.campo(Object.assign({ path: 'ideias.ed.' + path, label, tipo }, extra || {}));
    return a.sheetHead(esc(curto(it.titulo, 70))) + `<div class="sheet-b" style="display:flex; flex-direction:column; gap:16px">
      <div class="rates"><span class="tag ${cls}">${rot}</span>${it.fonte && it.fonte.nome ? `<span class="tag">${esc(it.fonte.nome)}</span>` : ''}<span class="tag">Guardada em ${dataBR(it.createdAt)}</span>${m.cenas ? `<span class="tag mono">${m.cenas} cenas</span>` : ''}${m.duracao ? `<span class="tag mono">${esc(m.duracao)}</span>` : ''}</div>
      <div class="kit-row">
        <button type="button" class="btn primary" data-a="x-id-estudio" data-id="${it.id}">${ic('estudio', 'sm')} Levar pro Estúdio</button>
        <button type="button" class="btn" data-a="x-id-gerar" data-id="${it.id}">${ic('spark', 'sm')} Gerar roteiro agora</button>
        ${X.prontoIA() ? `<button type="button" class="btn" data-a="x-id-organizar" data-id="${it.id}" ${S.organizando ? 'disabled' : ''}>${ic('spark', 'sm')} ${S.organizando || 'Organizar com IA'}</button>` : ''}
        <button type="button" class="btn ghost" data-a="x-id-copiar" data-id="${it.id}">${ic('copy', 'sm')} Copiar</button>
      </div>
      ${sc ? `<p class="kit-hint">Roteiro gerado a partir desta ideia: <b>${esc(curto(sc.titulo, 80))}</b> <button type="button" class="btn xs" data-a="x-id-abrir-script" data-s="${sc.id}">Ver na Biblioteca</button></p>` : ''}
      ${S.err ? `<div class="errnote warn" style="margin:0">${ic('alert', 'sm')}<span>${esc(S.err)}</span></div>` : ''}
      ${campo('titulo', 'Título', 'text')}
      <div class="g2">${campo('gancho', 'Gancho (primeira fala)', 'text')}${campo('formatoId', 'Formato sugerido', 'select', { opcoes: [['', 'Decidir no Estúdio']].concat(N.FORMATOS.map(f => [f.id, f.nome])) })}</div>
      ${campo('resumo', 'Resumo', 'textarea', { rows: 2, placeholder: 'Do que a ideia trata (a IA preenche se você pedir)' })}
      <div class="g2">${campo('objetivo', 'Objetivo', 'select', { opcoes: [['', 'Decidir no Estúdio']].concat((N.OBJETIVOS || []).map(o => [o[0], o[1]])) })}
        <div class="field"><span>Situação</span><div class="seg" role="group">${['nova', 'estudio', 'gerada', 'descartada'].map(k => `<button type="button" data-a="x-id-status" data-id="${it.id}" data-v="${k}" aria-pressed="${it.status === k}">${STATUS[k][0]}</button>`).join('')}</div></div></div>
      ${campo('texto', 'Texto da ideia (o original, edite à vontade)', 'textarea', { rows: 16 })}
      ${campo('nota', 'Sua anotação', 'textarea', { rows: 2, placeholder: 'Ex.: gravar com o Jefferson na quinta; trocar o final.' })}
      <div class="kit-row"><span class="grow faint" style="font-size:12.5px">As alterações salvam sozinhas.</span><button type="button" class="btn sm ${arm ? 'danger' : 'ghost'}" data-a="x-id-apagar" data-id="${it.id}">${ic('trash', 'sm')} ${arm ? 'Confirmar: apagar' : 'Apagar ideia'}</button></div>
    </div>`;
  }, { wide: true });

  /* ---------- ações ---------- */
  const achar = id => lista().find(x => x.id === id);
  function abrir(id) {
    const a = A(), it = achar(id); if (!it) return;
    const S = est(); S.err = '';
    S.ed = {}; CAMPOS_ED.forEach(k => { S.ed[k] = it[k] == null ? '' : it[k]; });
    a.ui.modal = { type: 'ideia', id }; a.renderModal();
  }
  X.action('x-id-abrir', el => abrir(el.dataset.id));
  X.action('x-id-estudio', el => { const it = achar(el.dataset.id); if (it) { clearTimeout(agenda); salvarEdicao(); paraEstudio(it, false); } });
  X.action('x-id-gerar', el => {
    const it = achar(el.dataset.id); if (!it) return;
    if (!X.prontoIA()) { A().toast('A IA não está disponível aqui. Leve pro Estúdio e use "Copiar prompt".', 'warn'); return; }
    clearTimeout(agenda); salvarEdicao(); paraEstudio(it, true);
  });
  X.action('x-id-guardar', () => guardarTexto());
  X.action('x-id-filtro', el => { est().filtro = el.dataset.f; X.refresh(); });
  X.action('x-id-copiar', el => { const it = achar(el.dataset.id); if (it) A().copy(`${it.titulo}\n\n${it.texto}`, 'Ideia'); });
  X.action('x-id-status', el => { const it = achar(el.dataset.id); if (!it) return; it.status = el.dataset.v; it.updatedAt = Date.now(); X.salvar('ideias', it); A().renderChrome(); A().renderModal(); });
  X.action('x-id-abrir-script', el => { const a = A(); a.ui.modal = null; a.go('biblioteca'); a.A['abrir-script']({ dataset: { s: el.dataset.s } }); });
  X.action('x-id-organizar', el => organizar([el.dataset.id]).then(() => { const M = A().ui.modal, it = M && achar(M.id); if (it) { CAMPOS_ED.forEach(k => { est().ed[k] = it[k] == null ? '' : it[k]; }); A().renderModal(); } }));
  X.action('x-id-organizar-tudo', () => organizar(lista().filter(x => !x.organizada && x.status !== 'descartada').map(x => x.id)));
  X.action('x-id-apagar', el => {
    const a = A(), M = a.ui.modal; if (!M || M.type !== 'ideia') return;
    if (!(M.delArm && Date.now() - M.delArm < 5000)) { M.delArm = Date.now(); a.renderModal(); return; }
    clearTimeout(agenda); X.apagar('ideias', el.dataset.id); a.closeModal(); a.renderChrome(); X.refresh(); a.toast('Ideia apagada.');
  });
  X.action('x-id-lote-fechar', () => { est().lote = null; X.refresh(); });
  X.action('x-id-lote-desfazer', () => { const S = est(); (S.lote ? S.lote.ids : []).forEach(id => X.apagar('ideias', id)); S.lote = null; A().renderChrome(); X.refresh(); });
  X.action('x-id-lote-juntar', () => {
    const S = est(), L = S.lote; if (!L) return;
    const fonte = (achar(L.ids[0]) || {}).fonte || { tipo: 'texto', nome: L.nome };
    L.ids.forEach(id => X.apagar('ideias', id));
    const it = criar({ titulo: L.nome.replace(/\.[a-z0-9]+$/i, ''), texto: L.texto, fonte });
    S.lote = it ? { ids: [it.id], nome: L.nome, texto: L.texto } : null; A().renderChrome(); X.refresh();
  });
  X.action('x-id-lote-ia', () => separarComIA());
  X.onChangeEvent(e => {
    if (e.target && e.target.id === 'id-arquivo') { const fl = [...(e.target.files || [])]; e.target.value = ''; if (fl.length) importar(fl); return true; }
    return false;
  });
  // arrastar documentos pra caixa de cima
  const alvoDrop = e => e.target && e.target.closest ? e.target.closest('#id-drop') : null;
  document.addEventListener('dragover', e => { const d = alvoDrop(e); if (d) { e.preventDefault(); d.classList.add('arrasta'); } });
  document.addEventListener('dragleave', e => { const d = alvoDrop(e); if (d && !d.contains(e.relatedTarget)) d.classList.remove('arrasta'); });
  document.addEventListener('drop', e => {
    const d = alvoDrop(e); if (!d) return;
    e.preventDefault(); d.classList.remove('arrasta');
    const fl = [...(e.dataTransfer.files || [])];
    if (fl.length) importar(fl);
    else { const t = e.dataTransfer.getData('text/plain'); if (t) { const S = est(); S.texto = (S.texto ? S.texto + '\n\n' : '') + t; X.refresh(); } }
  });

  X.css(`
.id-add{padding:18px; display:flex; flex-direction:column; gap:12px; max-width:980px; margin-bottom:18px; border-style:dashed; border-color:var(--line2); transition:border-color .15s, background .15s}
.id-add.arrasta{border-color:var(--amber); background:var(--amber-soft)}
.id-add textarea{min-height:92px}
.id-lote{padding:14px 16px; max-width:980px; margin-bottom:18px; display:flex; flex-direction:column; gap:8px; border-color:var(--amber-line); background:var(--amber-soft)}
.id-lote .kit-hint{margin:0}
.id-tools{margin:6px 0 4px; align-items:center; gap:10px}
.id-grid{display:grid; grid-template-columns:repeat(auto-fill, minmax(310px,1fr)); gap:14px}
.id-card{padding:18px; display:flex; flex-direction:column; gap:10px; min-width:0}
.id-card.estudio{box-shadow:inset 0 3px 0 var(--amber-line)}
.id-card.gerada{box-shadow:inset 0 3px 0 var(--good)}
.id-card.descartada{opacity:.65}
.id-card h3{margin:0; font-size:19px; line-height:1.25; overflow-wrap:anywhere}
.id-top{display:flex; align-items:center; gap:8px; font-size:12.5px}
.id-fonte{max-width:140px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap}
.id-r{margin:0; font-size:14px; line-height:1.45}
.id-g{margin:0; color:var(--ink2); font-size:13.5px; line-height:1.45; font-style:italic}
.id-ac{margin-top:auto; padding-top:4px}
.g2{display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:14px}
@media (max-width:760px){ .g2{grid-template-columns:minmax(0,1fr)} }
`);
})();
