/* Narrador de Impacto — aba Agente de criação de conteúdo.
   Um chat onde o criador fala com a IA e ela atualiza o app: perfil, memória (fatos, lições, preferências),
   virais por link, temas próprios e a ideia de um vídeo no Estúdio. A IA só PROPÕE; cada mudança aparece num
   cartão e só vale quando o criador toca em Aplicar (com Desfazer). Carrega depois de ig-semana.js. */
(function () {
  const X = window.NDX;
  if (!X || typeof X.view !== 'function') return;
  const esc = X.esc;
  const ic = (n, c) => X.ic(n, c);
  const A = () => window.NDA;
  const LS = 'ndi:agente:v1';

  X.icons.agente = '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M12 7v5"/><path d="M9.5 9.5h5"/>';
  X.icons.send = '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>';

  /* ---------- o que o agente pode mexer ---------- */
  // campos do Perfil (mesmos nomes da tela Perfil)
  const CAMPOS = {
    nome: 'Nome', apelido: 'Como te chamam', handle: '@ do Instagram', assinatura: 'Assinatura da legenda', promessa: 'Promessa da marca', nicho: 'Nicho',
    posicionamento: 'Posicionamento', publico: 'Público', tom: 'Tom por pilar', ofertas: 'Ofertas (isca, produto, mentoria)', bordao: 'Bordão de fechamento',
    ctaPalavra: 'Palavra-chave do CTA', seguidores: 'Seguidores hoje', metaSeguidores: 'Meta de seguidores', metaData: 'Prazo da meta', metaNegocio: 'Meta de negócio',
    credencial: 'Credencial real', proibidos: 'Títulos que você NÃO pode usar', permitidos: 'Como você pode se apresentar', gravacao: 'O que você consegue gravar e editar', visual: 'Identidade visual'
  };
  const LONGOS = ['posicionamento', 'publico', 'tom', 'ofertas', 'credencial', 'proibidos', 'permitidos', 'gravacao', 'visual', 'metaNegocio'];
  const NUMEROS = ['seguidores', 'metaSeguidores'];
  const VKEYS = ['tipo', 'assistido', 'link', 'handle', 'titulo', 'nicho', 'seguidores', 'views', 'curtidas', 'comentarios', 'compartilhamentos', 'salvamentos', 'duracao', 'postadoEm', 'audio', 'roteiro', 'textoTela', 'edicao', 'legenda', 'thumb'];
  const MEM = { fato: ['fatos', 'Fato'], licao: ['licoes', 'Lição'], pref: ['prefs', 'Preferência'] };
  const MAX_MSGS = 60;

  /* ---------- estado e salvamento da conversa (neste navegador) ---------- */
  const estado = () => {
    const s = X.state.agente = X.state.agente || { carregado: false, msgs: [], input: '', busy: false, err: '', ctl: null, ouvindo: false };
    if (!s.carregado) {
      s.carregado = true;
      try { const d = JSON.parse(localStorage.getItem(LS) || 'null'); if (d && Array.isArray(d.msgs)) s.msgs = d.msgs.filter(m => m && m.id && m.papel && typeof m.texto === 'string').slice(-MAX_MSGS); } catch (e) { }
    }
    return s;
  };
  const salvar = () => { try { localStorage.setItem(LS, JSON.stringify({ v: 1, msgs: estado().msgs.slice(-MAX_MSGS) })); } catch (e) { } };
  const DESFAZER = new Map(); // só na sessão: `${msgId}:${i}` -> função

  /* ---------- links ---------- */
  const limparUrl = u => {
    u = String(u).replace(/[.,;:!?)\]]+$/, '');
    try {
      const x = new URL(u);
      ['igsh', 'igshid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'si', 'feature'].forEach(p => x.searchParams.delete(p));
      return x.toString().replace(/\?$/, '');
    } catch (e) { return u; }
  };
  const linksDe = t => [...new Set((String(t).match(/https?:\/\/[^\s<>"')\]]+/gi) || []).map(limparUrl))];
  const infoLink = url => {
    const u = String(url || '');
    let m = u.match(/instagram\.com\/(?:([A-Za-z0-9._]+)\/)?(reel|reels|p|tv)\/([A-Za-z0-9_-]+)/i);
    if (m) {
      const usr = m[1] && !/^(reel|reels|p|tv|stories|explore)$/i.test(m[1]) ? '@' + m[1] : '';
      return { plataforma: 'instagram', tipo: m[2].toLowerCase() === 'p' ? 'carrossel' : 'reel', code: m[3], handle: usr };
    }
    m = u.match(/tiktok\.com\/@([A-Za-z0-9._]+)\/video\/(\d+)/i);
    if (m) return { plataforma: 'tiktok', tipo: 'reel', code: m[2], handle: '@' + m[1] };
    m = u.match(/(?:youtube\.com\/shorts\/|youtu\.be\/|youtube\.com\/watch\?v=)([A-Za-z0-9_-]{6,})/i);
    if (m) return { plataforma: 'youtube', tipo: 'reel', code: m[1], handle: '' };
    return null;
  };
  const viralComLink = link => {
    const i = infoLink(link);
    return (A().st.virais || []).find(v => v.link && (v.link === link || (i && (infoLink(v.link) || {}).code === i.code)));
  };

  /* ---------- ações: validar o que a IA propôs ---------- */
  function normalizarAcao(r) {
    if (!r || typeof r !== 'object') return null;
    const a = A(), E = a.E, N = a.N;
    const tipo = String(r.tipo || '').toLowerCase().trim();
    if (tipo === 'perfil') {
      const campo = String(r.campo || '').trim();
      if (!CAMPOS[campo]) return null;
      let valor = X.str(r.valor, LONGOS.includes(campo) ? 1500 : 300);
      if (!valor) return null;
      if (NUMEROS.includes(campo)) { const n = E.parseNum ? E.parseNum(valor) : Number(valor); if (n == null || !isFinite(n)) return null; valor = String(Math.round(n)); }
      if (campo === 'metaData' && !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return null;
      if (campo === 'handle' && !valor.startsWith('@')) valor = '@' + valor;
      const modo = r.modo === 'acrescentar' && LONGOS.includes(campo) ? 'acrescentar' : 'substituir';
      return { tipo, campo, valor, modo };
    }
    if (tipo === 'memoria') {
      const categoria = MEM[r.categoria] ? r.categoria : 'fato';
      const texto = X.str(r.texto, 400);
      return texto ? { tipo, categoria, texto } : null;
    }
    if (tipo === 'viral') {
      const link = limparUrl(X.str(r.link, 500));
      if (!/^https?:\/\//i.test(link)) return null;
      const info = infoLink(link);
      const formato = r.formato === 'carrossel' || r.formato === 'reel' ? r.formato : (info ? info.tipo : 'reel');
      let handle = X.str(r.handle, 60) || (info && info.handle) || '';
      if (handle && !handle.startsWith('@')) handle = '@' + handle;
      return { tipo, link, formato, titulo: X.str(r.titulo, 90), handle };
    }
    if (tipo === 'ideia') {
      const texto = X.str(r.texto, 6000);
      return texto ? { tipo, titulo: X.str(r.titulo, 110) || texto.replace(/\s+/g, ' ').slice(0, 70), texto } : null;
    }
    if (tipo === 'tema') {
      const nome = X.str(r.nome, 80);
      return nome ? { tipo, nome, frase: X.str(r.frase, 300), nota: X.str(r.nota, 300) } : null;
    }
    if (tipo === 'estudio') {
      const assunto = X.str(r.assunto, 600);
      if (!assunto) return null;
      const out = { tipo, assunto, gancho: X.str(r.gancho, 300), obs: X.str(r.obs, 600), ancora: X.str(r.ancora, 200), proximo: X.str(r.proximo, 200) };
      if (r.formato && E.formato(String(r.formato))) out.formato = String(r.formato);
      if (r.objetivo && (N.OBJETIVOS || []).some(o => o[0] === r.objetivo)) out.objetivo = r.objetivo;
      const tid = Number(r.tema); if (tid && E.tema(tid)) out.tema = tid;
      return out;
    }
    return null;
  }

  /* ---------- ações: aplicar e desfazer ---------- */
  function aplicar(a) {
    const ap = A(), st = ap.st, E = ap.E, S = ap.Store;
    if (a.tipo === 'perfil') {
      const ant = st.profile[a.campo];
      st.profile[a.campo] = a.modo === 'acrescentar' && ant ? String(ant).replace(/\s+$/, '') + '\n' + a.valor : a.valor;
      a.antes = ant == null ? '' : String(ant);
      S.saveEstado();
      return { desfazer: () => { st.profile[a.campo] = ant; S.saveEstado(); } };
    }
    if (a.tipo === 'memoria') {
      const [k] = MEM[a.categoria];
      const lista = st.memory[k] || (st.memory[k] = []);
      const ja = lista.find(x => String(x.texto || '').trim().toLowerCase() === a.texto.toLowerCase());
      if (ja) { a.nota = 'Já estava na memória.'; return {}; }
      const item = a.categoria === 'fato' ? { id: ap.newId('f'), texto: a.texto, data: E.hoje() }
        : a.categoria === 'licao' ? { id: ap.newId('l'), texto: a.texto, ativa: true, origem: 'Agente', data: E.hoje() }
          : { id: ap.newId('p'), texto: a.texto, ativa: true, data: E.hoje() };
      lista.unshift(item); S.saveEstado();
      return { desfazer: () => { st.memory[k] = st.memory[k].filter(x => x.id !== item.id); S.saveEstado(); } };
    }
    if (a.tipo === 'viral') {
      const ja = viralComLink(a.link);
      if (ja) { a.viralId = ja.id; a.nota = 'Este link já estava nos seus virais.'; return {}; }
      const v = { id: ap.newId('v'), createdAt: Date.now(), updatedAt: Date.now() };
      VKEYS.forEach(k => { v[k] = ''; });
      Object.assign(v, { tipo: a.formato, link: a.link, handle: a.handle, titulo: a.titulo });
      v.media = { views: '', curtidas: '', comentarios: '', compartilhamentos: '', salvamentos: '' };
      st.virais.unshift(v); S.saveViral(v);
      a.viralId = v.id;
      return { desfazer: () => { st.virais = st.virais.filter(x => x.id !== v.id); S.delViral(v.id); } };
    }
    if (a.tipo === 'ideia') {
      if (!X.ideias) throw Object.assign(new Error('sem banco'), { msg: 'O banco de ideias não está disponível.' });
      const it = X.ideias.criar({ titulo: a.titulo, texto: a.texto, fonte: { tipo: 'agente', nome: 'Agente' } });
      a.ideiaId = it.id;
      return { desfazer: () => { X.apagar('ideias', it.id); } };
    }
    if (a.tipo === 'tema') {
      let slot = 0; for (let i = 46; i <= 60; i++) if (!st.bank.temas[i]) { slot = i; break; }
      if (!slot) { const e = new Error('sem vaga'); e.msg = 'Os 15 espaços de temas próprios estão cheios. Apague um na tela Temas.'; throw e; }
      st.bank.temas[slot] = { nome: a.nome, frase: a.frase, nota: a.nota }; S.saveEstado();
      a.slot = slot;
      return { desfazer: () => { delete st.bank.temas[slot]; S.saveEstado(); } };
    }
    if (a.tipo === 'estudio') {
      const sd = ap.ui.studio;
      sd.mode = 'criar'; sd.assunto = a.assunto;
      if (a.obs) sd.obs = a.obs;
      if (a.ancora) sd.ancora = a.ancora;
      if (a.proximo) sd.proximo = a.proximo;
      if (a.formato) sd.formatoId = a.formato;
      if (a.objetivo) sd.objetivo = a.objetivo;
      if (a.tema) sd.temaId = a.tema;
      if (a.gancho) { sd.ganchoModo = 'meu'; sd.ganchoId = null; sd.ganchoTexto = a.gancho; sd.ganchoTravado = false; sd.colchetes = []; }
      ap.go('estudio');
      return {};
    }
    throw new Error('tipo desconhecido');
  }

  /* ---------- como cada ação aparece no cartão ---------- */
  function curto(t, n) { t = String(t || ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; }
  function descrever(a) {
    const ap = A(), E = ap.E, N = ap.N;
    if (a.tipo === 'perfil') {
      const atual = a.antes != null ? a.antes : (ap.st.profile[a.campo] == null ? '' : String(ap.st.profile[a.campo]));
      const corpo = a.modo === 'acrescentar'
        ? `<div class="ag-d"><span class="k">Acrescenta</span><p>${esc(a.valor)}</p></div>${atual ? `<div class="ag-d ja"><span class="k">Já tem</span><p>${esc(curto(atual, 160))}</p></div>` : ''}`
        : `${atual ? `<div class="ag-d ant"><span class="k">Antes</span><p>${esc(curto(atual, 160))}</p></div>` : ''}<div class="ag-d"><span class="k">Depois</span><p>${esc(a.valor)}</p></div>`;
      return { icone: 'perfil', titulo: 'Perfil · ' + CAMPOS[a.campo], corpo };
    }
    if (a.tipo === 'memoria') return { icone: 'brain', titulo: 'Memória · ' + MEM[a.categoria][1], corpo: `<div class="ag-d"><p>${esc(a.texto)}</p></div>` };
    if (a.tipo === 'viral') {
      const dup = viralComLink(a.link);
      return { icone: 'trend', titulo: 'Viral · ' + (a.formato === 'carrossel' ? 'Carrossel' : 'Reel'), corpo: `<div class="ag-d"><p class="ag-link">${esc(curto(a.link, 90))}</p>${a.handle || a.titulo ? `<p>${esc([a.handle, a.titulo].filter(Boolean).join(' · '))}</p>` : ''}${dup && a.status === 'pendente' ? '<p class="faint">Este link já está nos seus virais.</p>' : ''}</div>` };
    }
    if (a.tipo === 'ideia') return { icone: 'ideias', titulo: 'Ideia pro banco de ideias', corpo: `<div class="ag-d"><p><b>${esc(a.titulo)}</b></p><p class="faint">${esc(curto(a.texto, 220))}</p></div>` };
    if (a.tipo === 'tema') return { icone: 'temas', titulo: 'Tema próprio', corpo: `<div class="ag-d"><p><b>${esc(a.nome)}</b></p>${a.frase ? `<p>${esc(a.frase)}</p>` : ''}${a.nota ? `<p class="faint">${esc(a.nota)}</p>` : ''}</div>` };
    if (a.tipo === 'estudio') {
      const L = [['Sobre', a.assunto], ['Gancho', a.gancho], ['Formato', a.formato && (E.formato(a.formato) || {}).nome], ['Objetivo', a.objetivo && ((N.OBJETIVOS || []).find(o => o[0] === a.objetivo) || [])[1]], ['Tema', a.tema && `#${a.tema} ${(E.tema(a.tema) || {}).nome || ''}`], ['Observações', a.obs], ['Âncora', a.ancora], ['Próximo vídeo', a.proximo]].filter(x => x[1]);
      return { icone: 'estudio', titulo: 'Vídeo pro Estúdio', corpo: `<div class="ag-d">${L.map(([k, v]) => `<p><span class="k">${k}</span> ${esc(curto(v, 220))}</p>`).join('')}</div>` };
    }
    return { icone: 'alert', titulo: 'Ação', corpo: '' };
  }

  /* ---------- prompt ---------- */
  function contexto() {
    const ap = A(), st = ap.st, E = ap.E, N = ap.N, p = st.profile;
    const campos = Object.keys(CAMPOS).map(k => `- ${k} (${CAMPOS[k]}): ${p[k] ? curto(String(p[k]).replace(/\s+/g, ' '), 220) : '(vazio)'}`).join('\n');
    const mem = k => (st.memory[k] || []).filter(x => x.ativa !== false).slice(0, 12).map(x => '- ' + curto(x.texto, 160)).join('\n') || '(nada)';
    const virais = (st.virais || []).slice(0, 8).map(v => `- ${v.tipo === 'carrossel' ? 'carrossel' : 'reel'} ${v.handle || ''} ${v.titulo ? '"' + curto(v.titulo, 60) + '"' : ''} ${v.link || ''}`.replace(/\s+/g, ' ')).join('\n') || '(nenhum)';
    const temas = E.todosTemas().map(t => `${t.id}=${curto(t.nome, 40)}`).join(' · ');
    return `${X.ctxPerfil({ semVerdade: true, semAprendizados: true, semGravacao: true })}

═══ O QUE O APP GUARDA HOJE ═══
CAMPOS DO PERFIL (use estes nomes em "campo"):
${campos}

FATOS GUARDADOS:
${mem('fatos')}

LIÇÕES ATIVAS:
${mem('licoes')}

PREFERÊNCIAS DE ESCRITA:
${mem('prefs')}

VIRAIS SALVOS (${(st.virais || []).length}):
${virais}

TEMAS (id=nome): ${temas}
FORMATOS (id = nome): ${X.formatosLista().split('\n').map(l => l.replace(/ \(\d+–\d+ s\):.*$/, '')).join(' · ')}
OBJETIVOS (id): ${(N.OBJETIVOS || []).map(o => `${o[0]} = ${o[1]}`).join(' · ')}`;
  }
  const INSTRUCOES = `Você é o AGENTE DE CRIAÇÃO DE CONTEÚDO do Narrador de Impacto. O criador conversa com você, e você atualiza o app por ele: perfil, memória, virais, temas e a ideia de um vídeo no Estúdio. Fale como um sócio de conteúdo: direto, caloroso, em português do Brasil, sem travessão, sem bajulação e sem enrolação.

COMO TRABALHAR
- Você só PROPÕE mudanças. O criador confirma cada uma num cartão. Nunca diga que já aplicou ou salvou: diga "montei o cartão" ou "é só aplicar".
- Nunca invente dado sobre o criador ou o negócio (número, caso, credencial, preço, prazo). Use só o que ele disse nesta conversa ou o que já está no app. Se faltar algo que muda o resultado, faça de 1 a 3 perguntas objetivas e NÃO proponha a ação ainda.
- Contar algo sobre ele ou a empresa: se couber num campo do perfil, proponha "perfil" (modo "acrescentar" para somar a um texto que já existe, "substituir" para trocar). Fato verificável vira "memoria" categoria "fato". Jeito de escrever que ele quer ou não quer vira "memoria" categoria "pref". Aprendizado de conteúdo vira "licao".
- Descrever um vídeo que quer criar: proponha "estudio" com o assunto bem escrito. Escolha formato, objetivo e tema do banco quando a escolha for clara pelo que ele disse e pelo perfil, e explique em uma linha por que. Se a ideia estiver vaga demais (sem assunto, sem ângulo), pergunte antes. Se ele já tiver gancho, passe em "gancho". Depois do cartão, diga que é só aplicar e apertar "Rodar o take" no Estúdio.
- Link de vídeo (Instagram, TikTok, YouTube): proponha "viral", um cartão por link. Você NÃO consegue abrir nem ver o conteúdo do link, e deve dizer isso quando for relevante: os números e o conteúdo entram quando ele abrir o viral e subir o vídeo, os slides ou os prints.
- Ideia de vídeo que ele quer guardar pra depois, sem produzir agora: "ideia", com o texto da ideia como ele contou (sem reescrever nem completar). Não gere roteiro nem leve pro Estúdio a menos que ele peça.
- Tema novo para o banco: "tema". Use só quando ele pedir um tema.
- Não proponha ação que ele não pediu e que não decorre da conversa. Em dúvida entre agir e perguntar, pergunte.
- Respostas curtas: até uns 120 palavras, sem listas longas, sem repetir o que já está nos cartões.`;
  const FORMATO = `Responda SOMENTE com JSON válido, sem markdown, neste formato:
{
  "resposta": "o que você diz ao criador (texto corrido, pode ter perguntas)",
  "acoes": [ zero ou mais, no máximo 6 ]
}
Tipos de ação:
{"tipo":"perfil","campo":"<um dos campos do perfil>","valor":"texto","modo":"substituir"|"acrescentar"}   (seguidores e metaSeguidores só com número; metaData como AAAA-MM-DD)
{"tipo":"memoria","categoria":"fato"|"licao"|"pref","texto":"uma frase"}
{"tipo":"viral","link":"https://...","formato":"reel"|"carrossel","titulo":"assunto em até 8 palavras (opcional)","handle":"@perfil (opcional)"}
{"tipo":"ideia","titulo":"título curto","texto":"a ideia, como o criador contou"}
{"tipo":"tema","nome":"...","frase":"a tese em uma frase","nota":"como abordar"}
{"tipo":"estudio","assunto":"sobre o que é o vídeo, bem escrito","gancho":"ideia do gancho (opcional)","formato":"<id do formato>","objetivo":"<id do objetivo>","tema":<número do tema>,"obs":"...","ancora":"...","proximo":"..."}  (campos opcionais podem sair)`;

  function montarPrompt(S) {
    const hist = S.msgs.slice(-16).map(m => {
      if (m.papel === 'eu') return `CRIADOR: ${m.texto}`;
      const ac = (m.acoes || []).map(a => `[${a.tipo}${a.campo ? ':' + a.campo : ''} → ${a.status}]`).join(' ');
      return `AGENTE: ${m.texto}${ac ? '\n(cartões: ' + ac + ')' : ''}`;
    }).join('\n\n');
    const ult = [...S.msgs].reverse().find(m => m.papel === 'eu');
    const links = ult ? linksDe(ult.texto) : [];
    return `${INSTRUCOES}\n\n${contexto()}\n\n═══ CONVERSA ATÉ AGORA ═══\n${hist}\n\n${links.length ? `LINKS NA ÚLTIMA MENSAGEM: ${links.join(' | ')}\n\n` : ''}${FORMATO}`;
  }

  /* ---------- enviar ---------- */
  async function enviar(forcado) {
    const S = estado(), ap = A();
    if (S.busy) return;
    if (!X.prontoIA()) { S.err = 'A IA não está disponível nesta visualização.'; pintar(); return; }
    const inp = document.getElementById('ag-input');
    const texto = String(forcado != null ? forcado : (inp ? inp.value : S.input) || '').trim();
    if (!texto) return;
    S.input = ''; if (inp) { inp.value = ''; alturaInput(inp); }
    if (S.ouvindo) pararMic();
    S.msgs.push({ id: ap.newId('g'), papel: 'eu', texto: texto.slice(0, 4000), ts: Date.now() });
    S.busy = true; S.err = ''; S.ctl = new AbortController();
    salvar(); pintar();
    try {
      const r = await X.ia(montarPrompt(S), { tier: 'default', signal: S.ctl.signal });
      if (!r || typeof r !== 'object') throw { msg: 'A resposta veio fora do formato esperado. Tente de novo.', kind: 'bad', code: 'invalid_json' };
      const id = ap.newId('g');
      let acoes = X.arr(r.acoes, 6, normalizarAcao).map((a, i) => Object.assign({ id: id + '-' + i, status: 'pendente' }, a));
      // rede de segurança: todo link de vídeo da mensagem vira um cartão de viral, mesmo que a IA tenha esquecido
      linksDe(texto).forEach(l => {
        const info = infoLink(l); if (!info) return;
        if (acoes.some(a => a.tipo === 'viral' && (a.link === l || (infoLink(a.link) || {}).code === info.code))) return;
        if (acoes.length >= 8) return;
        acoes.push({ id: id + '-l' + acoes.length, status: 'pendente', tipo: 'viral', link: l, formato: info.tipo, titulo: '', handle: info.handle });
      });
      const resposta = X.str(r.resposta, 2500).replace(/\s*—\s*/g, ', ') || (acoes.length ? 'Montei os cartões abaixo. É só aplicar o que fizer sentido.' : 'Não entendi bem. Pode me dizer de outro jeito?');
      S.msgs.push({ id, papel: 'agente', texto: resposta, ts: Date.now(), acoes });
    } catch (e) {
      if (e && e.code === 'cancelled') S.err = 'Parado. Pode mandar de novo quando quiser.';
      else S.err = (e && e.msg) || 'Não deu certo agora. Tente de novo.';
    }
    S.busy = false; S.ctl = null;
    salvar(); pintar(S.err ? true : 'resposta');
    try { ap.renderChrome(); } catch (e) { } // atualiza o aviso de cartões pendentes na aba
  }

  function reenviar() {
    const S = estado(); if (S.busy) return;
    const i = S.msgs.map(m => m.papel).lastIndexOf('eu'); if (i < 0) return;
    const [m] = S.msgs.splice(i, 1);
    // tira também o que a IA respondeu depois dessa mensagem, se houver
    S.msgs.length = Math.min(S.msgs.length, i);
    S.err = ''; salvar(); enviar(m.texto);
  }

  /* ---------- cartões: aplicar, descartar, desfazer ---------- */
  const achar = (mid, i) => { const m = estado().msgs.find(x => x.id === mid); return m && m.acoes && m.acoes[i] ? { m, a: m.acoes[i] } : null; };
  function aplicarUma(mid, i) {
    const f = achar(mid, i); if (!f || f.a.status !== 'pendente') return false;
    try {
      const r = aplicar(f.a) || {};
      f.a.status = 'aplicada';
      if (r.desfazer) DESFAZER.set(mid + ':' + i, r.desfazer);
      return true;
    } catch (e) { f.a.status = 'erro'; f.a.nota = e.msg || 'Não consegui aplicar.'; return false; }
  }
  function depoisDeMudar(tipoMudou) {
    const ap = A();
    salvar();
    if (ap.ui.view !== 'agente') return;
    ap.renderChrome();
    if (tipoMudou) pintar(false);
  }

  X.action('x-ag-enviar', () => enviar());
  X.action('x-ag-parar', () => { const S = estado(); if (S.ctl) { try { S.ctl.abort(); } catch (e) { } } });
  X.action('x-ag-retry', () => reenviar());
  X.action('x-ag-nova', () => { const S = estado(); X.parar(S); S.msgs = []; S.err = ''; S.busy = false; DESFAZER.clear(); salvar(); X.refresh(); });
  X.action('x-ag-modelo', el => {
    const inp = document.getElementById('ag-input'); if (!inp) return;
    inp.value = el.dataset.t || ''; estado().input = inp.value; alturaInput(inp); inp.focus();
    try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) { }
  });
  X.action('x-ag-aplicar', el => { if (aplicarUma(el.dataset.m, Number(el.dataset.i))) depoisDeMudar(true); else pintar(false); });
  X.action('x-ag-aplicar-tudo', el => {
    const m = estado().msgs.find(x => x.id === el.dataset.m); if (!m) return;
    // o cartão do Estúdio fica de fora: ele leva você pra outra tela, então tem botão próprio
    (m.acoes || []).forEach((a, i) => { if (a.status === 'pendente' && a.tipo !== 'estudio') aplicarUma(m.id, i); });
    depoisDeMudar(true);
  });
  X.action('x-ag-descartar', el => { const f = achar(el.dataset.m, Number(el.dataset.i)); if (f && f.a.status === 'pendente') { f.a.status = 'descartada'; salvar(); pintar(false); } });
  X.action('x-ag-desfazer', el => {
    const k = el.dataset.m + ':' + el.dataset.i, fn = DESFAZER.get(k), f = achar(el.dataset.m, Number(el.dataset.i));
    if (!fn || !f) return;
    try { fn(); f.a.status = 'desfeita'; DESFAZER.delete(k); } catch (e) { }
    depoisDeMudar(true);
  });
  X.action('x-ag-abrir-viral', el => { const ap = A(); ap.go('virais'); ap.A['abrir-viral']({ dataset: { v: el.dataset.v } }); });
  X.action('x-ag-ir', el => A().go(el.dataset.v));

  /* ---------- ditado por voz (onde o navegador deixar) ---------- */
  let rec = null;
  function pararMic() { const S = estado(); if (rec) { try { rec.stop(); } catch (e) { } } S.ouvindo = false; }
  X.action('x-ag-mic', () => {
    const S = estado(), inp = document.getElementById('ag-input'); if (!inp) return;
    if (rec) { pararMic(); return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { S.err = 'O ditado por voz não está disponível neste navegador. No celular use o microfone do teclado; no computador, Windows + H.'; pintar(false); return; }
    rec = new SR(); rec.lang = 'pt-BR'; rec.continuous = true; rec.interimResults = false;
    rec.onresult = e => {
      let fin = ''; for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) fin += e.results[i][0].transcript + ' ';
      if (fin) { const base = inp.value.replace(/\s+$/, ''); inp.value = (base ? base + ' ' : '') + fin.trim(); S.input = inp.value; alturaInput(inp); }
    };
    rec.onerror = e => { S.err = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'O microfone está bloqueado aqui. Libere o acesso ao microfone ou use o ditado do teclado.' : 'O ditado parou. Tente de novo.'; };
    rec.onend = () => { rec = null; S.ouvindo = false; pintar(false); };
    try { rec.start(); S.ouvindo = true; S.err = ''; } catch (e) { rec = null; S.err = 'Não consegui abrir o microfone.'; }
    pintar(false);
  });

  /* ---------- tela ---------- */
  const INICIOS = [
    ['Quero gravar um vídeo', 'Quero gravar um vídeo sobre '],
    ['Mudou algo na minha empresa', 'Mudou uma coisa na minha empresa: '],
    ['Quero que você saiba de mim', 'Quero que você saiba que eu '],
    ['Guardar um viral por link', 'Guarda esse viral pra eu usar depois: https://www.instagram.com/reel/']
  ];
  function acaoHTML(m, a, i) {
    const d = descrever(a), tem = DESFAZER.has(m.id + ':' + i);
    let rodape = '';
    if (a.status === 'pendente') rodape = `<button type="button" class="btn sm primary" data-a="x-ag-aplicar" data-m="${m.id}" data-i="${i}">${ic('check', 'sm')} ${a.tipo === 'estudio' ? 'Levar pro Estúdio' : 'Aplicar'}</button><button type="button" class="btn sm ghost" data-a="x-ag-descartar" data-m="${m.id}" data-i="${i}">Descartar</button>`;
    else if (a.status === 'aplicada') rodape = `<span class="tag good">${ic('check', 'sm')} ${a.tipo === 'estudio' ? 'Enviado ao Estúdio' : 'Aplicado'}</span>${a.nota ? `<span class="faint">${esc(a.nota)}</span>` : ''}${a.tipo === 'viral' && a.viralId ? `<button type="button" class="btn xs" data-a="x-ag-abrir-viral" data-v="${a.viralId}">Abrir o viral</button>` : ''}${a.tipo === 'estudio' ? `<button type="button" class="btn xs" data-a="x-ag-ir" data-v="estudio">Abrir o Estúdio</button>` : ''}${a.tipo === 'ideia' ? `<button type="button" class="btn xs" data-a="x-ag-ir" data-v="ideias">Ver nas Ideias</button>` : ''}${tem ? `<button type="button" class="btn xs ghost" data-a="x-ag-desfazer" data-m="${m.id}" data-i="${i}">Desfazer</button>` : ''}`;
    else if (a.status === 'descartada') rodape = '<span class="tag">Descartado</span>';
    else if (a.status === 'desfeita') rodape = '<span class="tag">Desfeito</span>';
    else rodape = `<span class="tag bad">${ic('alert', 'sm')} Não aplicou</span><span class="faint">${esc(a.nota || '')}</span>`;
    return `<div class="ag-acao ${a.status}"><div class="ag-ah">${ic(d.icone, 'sm')}<b>${esc(d.titulo)}</b></div>${d.corpo}<div class="kit-row ag-af">${rodape}</div></div>`;
  }
  function msgHTML(m) {
    if (m.papel === 'eu') return `<div class="ag-m eu"><div class="ag-b">${esc(m.texto)}</div></div>`;
    const ac = m.acoes || [], pend = ac.filter(a => a.status === 'pendente' && a.tipo !== 'estudio').length;
    return `<div class="ag-m agente"><div class="ag-b">${esc(m.texto)}</div>${ac.map((a, i) => acaoHTML(m, a, i)).join('')}${pend > 1 ? `<button type="button" class="btn sm" data-a="x-ag-aplicar-tudo" data-m="${m.id}">${ic('check', 'sm')} Aplicar os ${pend} cartões</button>` : ''}</div>`;
  }
  function msgsHTML(S) {
    if (!S.msgs.length) {
      return `<div class="ag-vazio"><div class="ag-vz-t">${ic('agente', 'lg')}<b>Fale comigo como falaria com um sócio de conteúdo.</b></div>
        <p>Eu entendo o seu perfil, a sua memória e os seus virais, e monto as mudanças pra você aplicar com um toque.</p>
        <ul><li>Descreva um vídeo que quer criar e eu preparo no Estúdio.</li><li>Conte algo da sua empresa ou de você e eu atualizo o Perfil e a memória.</li><li>Cole o link de um vídeo e eu guardo nos Virais pra usar depois.</li></ul>
        <div class="rates">${INICIOS.map(([r, t]) => `<button type="button" class="chip" data-a="x-ag-modelo" data-t="${esc(t)}">${esc(r)}</button>`).join('')}</div></div>`;
    }
    return S.msgs.map(msgHTML).join('');
  }
  function rodapeHTML(S) {
    const sem = !X.prontoIA();
    return `${S.busy ? `<div class="ag-pensa"><div class="scan"></div><span>O agente está pensando…</span><button type="button" class="btn xs ghost" data-a="x-ag-parar">${ic('stop', 'sm')} Parar</button></div>` : ''}
      ${S.err ? `<div class="errnote warn" style="margin:0">${ic('alert', 'sm')}<span>${esc(S.err)}</span>${/^Parado/.test(S.err) ? '' : `<button type="button" class="btn xs" data-a="x-ag-retry" style="margin-left:auto">Tentar de novo</button>`}</div>` : ''}
      ${sem ? `<div class="errnote warn" style="margin:0">${ic('alert', 'sm')}<span>A IA não está disponível nesta visualização. O agente precisa dela pra conversar.</span></div>` : ''}`;
  }
  function pintar(rolar) {
    const m = document.getElementById('ag-msgs'); if (!m) return;
    const S = estado(), perto = m.scrollHeight - m.scrollTop - m.clientHeight < 120;
    m.innerHTML = msgsHTML(S);
    const r = document.getElementById('ag-status'); if (r) r.innerHTML = rodapeHTML(S);
    const bt = document.getElementById('ag-enviar'); if (bt) bt.disabled = S.busy || !X.prontoIA();
    const mic = document.getElementById('ag-mic'); if (mic) { mic.setAttribute('aria-pressed', S.ouvindo ? 'true' : 'false'); mic.classList.toggle('primary', !!S.ouvindo); }
    if (rolar === 'resposta') { const u = [...m.querySelectorAll('.ag-m.agente')].pop(); m.scrollTop = u ? Math.max(0, u.offsetTop - 12) : m.scrollHeight; }
    else if (rolar !== false || perto) m.scrollTop = m.scrollHeight;
  }
  function alturaInput(el) { el.style.height = 'auto'; el.style.height = Math.min(160, el.scrollHeight) + 'px'; }

  X.view('agente', {
    nome: 'Agente', after: 'semana',
    count: () => { try { const n = estado().msgs.filter(m => (m.acoes || []).some(a => a.status === 'pendente')).length; return n || null; } catch (e) { return null; } },
    render() {
      const S = estado();
      return `<div class="vh ag-vh"><div><div class="eyebrow">Conversa que atualiza o app</div><h1>Seu <em>agente</em></h1>
        <p>Conte do seu negócio, descreva um vídeo ou cole um link. Eu monto as mudanças em cartões e você aplica o que quiser.</p></div>
        <div class="toolbar">${S.msgs.length ? `<button type="button" class="btn sm" data-a="x-ag-nova">${ic('plus', 'sm')} Nova conversa</button>` : ''}</div></div>
      <div class="card ag">
        <div class="ag-msgs" id="ag-msgs" aria-live="polite">${msgsHTML(S)}</div>
        <div id="ag-status" class="ag-status">${rodapeHTML(S)}</div>
        <div class="ag-in">
          <textarea id="ag-input" data-bind="x.agente.input" rows="1" placeholder="Fale com o agente…" title="Enter envia. Shift + Enter pula linha." aria-label="Mensagem para o agente">${esc(S.input)}</textarea>
          <button type="button" class="btn icon-btn ${S.ouvindo ? 'primary' : ''}" id="ag-mic" data-a="x-ag-mic" aria-label="Ditar por voz" aria-pressed="${S.ouvindo}" title="Ditar por voz">${ic('mic')}</button>
          <button type="button" class="btn primary" id="ag-enviar" data-a="x-ag-enviar" ${S.busy || !X.prontoIA() ? 'disabled' : ''}>${ic('send', 'sm')} Enviar</button>
        </div>
      </div>`;
    },
    mount() {
      const m = document.getElementById('ag-msgs'); if (m) m.scrollTop = estado().msgs.length ? m.scrollHeight : 0; // conversa vazia abre do começo do texto
      const i = document.getElementById('ag-input'); if (i) alturaInput(i);
    }
  });

  // Enter envia, Shift + Enter pula linha; a caixa cresce conforme o texto
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target && e.target.id === 'ag-input') { e.preventDefault(); enviar(); }
  });
  document.addEventListener('input', e => { if (e.target && e.target.id === 'ag-input') alturaInput(e.target); });

  X.css(`
.ag{display:flex; flex-direction:column; height:calc(100dvh - 250px); min-height:460px; max-width:920px; padding:0; overflow:hidden}
.ag-msgs{position:relative; flex:1; min-height:0; overflow-y:auto; padding:20px; display:flex; flex-direction:column; gap:16px}
.ag-m{display:flex; flex-direction:column; gap:8px; max-width:min(740px, 94%)}
.ag-m.eu{align-self:flex-end; align-items:flex-end}
.ag-b{padding:11px 14px; border-radius:16px; font-size:15px; line-height:1.55; white-space:pre-wrap; overflow-wrap:anywhere}
.ag-m.eu .ag-b{background:var(--amber-soft); border:1px solid var(--amber-line); border-bottom-right-radius:5px}
.ag-m.agente .ag-b{background:var(--panel2); border:1px solid var(--line); border-bottom-left-radius:5px}
.ag-m.agente > .btn{align-self:flex-start}
.ag-acao{border:1px solid var(--line2); background:var(--bg2); border-radius:14px; padding:12px 14px; display:flex; flex-direction:column; gap:8px; min-width:0}
.ag-acao.pendente{border-color:var(--amber-line)}
.ag-acao.descartada,.ag-acao.desfeita{opacity:.6}
.ag-ah{display:flex; gap:8px; align-items:center; font-size:13.5px}
.ag-ah .ic{color:var(--amber-text)}
.ag-d p{margin:0 0 4px; font-size:14px; line-height:1.45; overflow-wrap:anywhere}
.ag-d .k{font-size:13px; color:var(--ink3); margin-right:6px; font-weight:600}
.ag-d.ant,.ag-d.ja{opacity:.7} .ag-d.ant p{text-decoration:line-through}
.ag-link{font-family:var(--f-mono); font-size:12.5px !important; color:var(--ink2)}
.ag-af{margin-top:2px}
.ag-status{padding:0 16px; display:flex; flex-direction:column; gap:8px}
.ag-status:not(:empty){padding-bottom:8px}
.ag-pensa{display:flex; align-items:center; gap:12px; font-size:13.5px; color:var(--ink2)}
.ag-pensa .scan{flex:0 0 90px; margin:0}
.ag-in{display:flex; gap:8px; align-items:flex-end; padding:12px; border-top:1px solid var(--line); background:var(--panel)}
.ag-in textarea{min-height:44px; max-height:160px; resize:none; flex:1; line-height:1.4}
.ag-in .btn{height:44px}
.ag-vazio{margin:auto; max-width:560px; display:flex; flex-direction:column; gap:12px; color:var(--ink2); font-size:14.5px}
.ag-vazio p{margin:0}
.ag-vazio ul{margin:0; padding-left:20px; display:flex; flex-direction:column; gap:4px}
.ag-vz-t{display:flex; gap:10px; align-items:center; color:var(--ink); font-size:17px}
.ag-vz-t .ic{color:var(--amber)}
@media (max-width:860px){
  .ag-vh{margin-bottom:12px; gap:8px; flex-wrap:nowrap; align-items:center} .ag-vh p,.ag-vh .eyebrow{display:none} .ag-vh h1{margin:0; font-size:32px}
  .ag{height:calc(100dvh - var(--topo) - var(--base) - 64px); min-height:320px; margin:0 -16px calc(-32px); border-width:1px 0 0; border-radius:0}
  .ag-msgs{padding:16px; overscroll-behavior:contain} .ag-m{max-width:100%} .ag-b{font-size:17px} .ag-d p{font-size:16px} .ag-ah{font-size:15px} .ag-vazio{font-size:17px; margin:0} .ag-vz-t{font-size:19px}
  .ag-in textarea{min-height:48px} :root .ag-in .btn{height:48px} #ag-enviar{width:48px; padding:0; font-size:0; gap:0} #ag-enviar .ic{width:20px; height:20px}
}
`);
})();
