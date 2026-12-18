/* Faz o Narrador de Impacto rodar fora do claude.ai.
   No claude.ai o app pede a IA pra `window.claude.use('sample')`. Aqui essa chamada vai pra /api/ia (função da Vercel
   que guarda a chave da Anthropic). O restante do app não muda.
   - sample / sample.json / sample.limits: IA em fluxo, com imagens
   - downloads.save: baixa o arquivo pelo navegador
   - user, db, mcp: não existem aqui (o app já tem plano B: salva neste navegador; o vidIQ some do formulário)
   Trocar de "chave no servidor" para "cada pessoa com a sua chave" é mexer só na função `transporte` lá embaixo. */
(function () {
  'use strict';
  const API = '/api/ia', ENTRAR = '/api/entrar';
  const IMG_MAX = 6, IMG_LADO = 1280;

  const avisar = (msg, tipo) => { try { if (window.NDA && window.NDA.toast) window.NDA.toast(msg, tipo || 'bad'); } catch (e) { } };
  const erro = (code, message, extra) => Object.assign(new Error(message || code), { code, message: message || code }, extra || {});

  /* ---------- acesso por senha ---------- */
  let loginP = null;
  async function estado() {
    try { return await (await fetch(ENTRAR, { credentials: 'same-origin' })).json(); } catch (e) { return { ok: false, rede: true }; }
  }
  function pedirSenha(est) {
    if (loginP) return loginP;
    loginP = new Promise(resolve => {
      const raiz = document.createElement('div');
      raiz.id = 'nd-login';
      raiz.setAttribute('role', 'dialog'); raiz.setAttribute('aria-modal', 'true'); raiz.setAttribute('aria-label', 'Entrar no Narrador de Impacto');
      raiz.style.cssText = 'position:fixed;inset:0;z-index:99999;display:grid;place-items:center;padding:20px;background:var(--bg,#0A0C11);color:var(--ink,#EEF0F5);font-family:var(--f-body,system-ui,sans-serif)';
      const configurado = est && est.senha !== false && est.chave !== false;
      raiz.innerHTML = `<form id="nd-login-form" style="width:min(100%,380px);display:flex;flex-direction:column;gap:14px;padding:26px;border:1px solid var(--line,#232A37);border-radius:18px;background:var(--panel,#12161F)">
        <div style="font-family:var(--f-disp,'Big Shoulders Display',sans-serif);font-weight:800;font-size:30px;line-height:.95;text-transform:uppercase;letter-spacing:.02em">Narrador<br><span style="color:var(--amber,#FFB547);font-size:19px;letter-spacing:.2em">de impacto</span></div>
        ${configurado ? `<label style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--ink2,#A9B1C2)">Senha de acesso
          <input id="nd-senha" type="password" autocomplete="current-password" required style="height:44px;padding:0 12px;border-radius:10px;border:1px solid var(--line2,#303848);background:var(--bg2,#0E1118);color:inherit;font-size:16px"></label>
          <button type="submit" id="nd-entrar" style="height:44px;border:0;border-radius:10px;background:var(--amber,#FFB547);color:var(--amber-ink,#1B1204);font-weight:700;font-size:15px;cursor:pointer">Entrar</button>`
          : `<p style="margin:0;font-size:14px;line-height:1.5;color:var(--warn,#F4C54E)">O servidor ainda não está configurado. Falta ${est && est.senha === false ? 'a variável APP_PASSWORD' : ''}${est && est.senha === false && est.chave === false ? ' e ' : ''}${est && est.chave === false ? 'a variável ANTHROPIC_API_KEY' : ''} na Vercel (veja site/LEIA-ME.md).</p>`}
        <p id="nd-erro" role="alert" style="margin:0;min-height:1.2em;font-size:13px;color:var(--bad,#FF6F6F)"></p>
      </form>`;
      document.body.appendChild(raiz);
      const inp = raiz.querySelector('#nd-senha'); if (inp) inp.focus();
      raiz.querySelector('#nd-login-form').addEventListener('submit', async ev => {
        ev.preventDefault();
        const btn = raiz.querySelector('#nd-entrar'), msg = raiz.querySelector('#nd-erro');
        if (!inp) return;
        btn.disabled = true; msg.textContent = '';
        try {
          const r = await fetch(ENTRAR, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ senha: inp.value }) });
          if (r.ok) { raiz.remove(); loginP = null; resolve(true); return; }
          msg.textContent = r.status === 401 ? 'Senha incorreta.' : 'Não deu pra entrar agora. Tente de novo.';
        } catch (e) { msg.textContent = 'Sem conexão com o servidor.'; }
        btn.disabled = false; inp.select();
      });
    });
    return loginP;
  }
  async function garantirAcesso() {
    const est = await estado();
    if (est.ok) return true;
    return pedirSenha(est);
  }

  /* ---------- imagens: reduz antes de mandar (a Vercel aceita corpo de até 4,5 MB) ---------- */
  const paraBase64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
  async function imagem(blob) {
    try {
      const bmp = await createImageBitmap(blob);
      const k = Math.min(1, IMG_LADO / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
      if (bmp.close) bmp.close();
      const jpg = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.82));
      if (jpg) return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await paraBase64(jpg) } };
    } catch (e) { }
    if (/^image\/(jpeg|png|webp|gif)$/.test(blob.type) && blob.size < 3 * 1024 * 1024) return { type: 'image', source: { type: 'base64', media_type: blob.type, data: await paraBase64(blob) } };
    throw erro('invalid_image', 'Não consegui ler uma das imagens.');
  }

  /* ---------- transporte: única parte que muda se cada pessoa passar a usar a própria chave ---------- */
  async function transporte(corpo, signal) {
    return fetch(API, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo), signal });
  }

  /* ---------- sample ---------- */
  function mapearErroHttp(r, dados) {
    if (dados && dados.erro === 'sem_chave') { avisar('A chave da IA não está configurada no servidor (ANTHROPIC_API_KEY ou GROQ_API_KEY na Vercel).'); return erro('server_unavailable', 'sem chave'); }
    if (r.status === 413 || (dados && dados.status === 413) || (dados && dados.erro === 'grande_demais')) return erro('prompt_too_large', 'grande demais');
    if (dados && dados.erro === 'anthropic') {
      const s = dados.status;
      if (s === 429 || s === 529 || s === 503) return erro('rate_limited', dados.mensagem);
      if (s === 401 || s === 403) { avisar('O provedor de IA recusou a chave do servidor. Confira a chave na Vercel.'); return erro('server_unavailable', 'chave recusada'); }
      if (s === 404) { avisar('Modelo não encontrado no provedor de IA. Ajuste os modelos (MODELO_* ou GROQ_MODELO_*) na Vercel.'); return erro('server_unavailable', 'modelo'); }
      if (s === 400 && /too long|too large|maximum|context/i.test(dados.mensagem || '')) return erro('prompt_too_large', dados.mensagem);
      if (s === 400 && /credit|balance/i.test(dados.mensagem || '')) { avisar('Sem saldo na conta do provedor de IA. Adicione crédito.'); return erro('server_unavailable', 'sem saldo'); }
      return erro('server_unavailable', dados.mensagem || 'erro da Anthropic');
    }
    return erro('server_unavailable', (dados && dados.erro) || 'HTTP ' + r.status);
  }

  async function sample(input, opts) {
    opts = opts || {};
    const imgs = (opts.images || []).slice(0, IMG_MAX);
    const blocos = [];
    for (const b of imgs) blocos.push(await imagem(b));
    let msgs;
    if (typeof input === 'string') msgs = [{ role: 'user', content: input }];
    else if (Array.isArray(input)) msgs = input.map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content == null ? '' : m.content) }));
    else throw erro('invalid_input', 'entrada inválida');
    if (!msgs.length || msgs[msgs.length - 1].role !== 'user') throw erro('invalid_input', 'a última mensagem precisa ser do usuário');
    if (blocos.length) { const u = msgs[msgs.length - 1]; u.content = blocos.concat([{ type: 'text', text: u.content }]); }
    const tier = opts.modelTier === 'complex' || opts.modelTier === 'quick' ? opts.modelTier : 'default';
    const corpo = { messages: msgs, tier, max_tokens: opts.maxTokens || 8000 };
    if (opts._json) corpo.system = 'Responda somente com JSON válido, sem nenhum texto antes ou depois e sem cercas de markdown.';

    let texto = '', parou = '', tentou = false;
    for (;;) {
      let r;
      try { r = await transporte(corpo, opts.signal); }
      catch (e) { if (e && e.name === 'AbortError') throw erro('cancelled', 'cancelado', { text: texto }); throw erro('server_unavailable', 'sem conexão', { text: texto }); }
      if (r.status === 401 && !tentou) { tentou = true; await pedirSenha(await estado()); continue; }
      if (!r.ok) { let d = null; try { d = await r.json(); } catch (e) { } throw mapearErroHttp(r, d); }
      try {
        const leitor = r.body.getReader(), dec = new TextDecoder();
        let resto = '';
        for (;;) {
          const { done, value } = await leitor.read();
          if (done) break;
          resto += dec.decode(value, { stream: true });
          let i;
          while ((i = resto.indexOf('\n\n')) >= 0) {
            const bloco = resto.slice(0, i); resto = resto.slice(i + 2);
            const linha = bloco.split('\n').find(l => l.startsWith('data:'));
            if (!linha) continue;
            let ev; try { ev = JSON.parse(linha.slice(5).trim()); } catch (e) { continue; }
            if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') {
              texto += ev.delta.text;
              if (opts.onText) { try { opts.onText({ text: texto, delta: ev.delta.text }); } catch (e) { } }
            } else if (ev.type === 'message_delta' && ev.delta && ev.delta.stop_reason) parou = ev.delta.stop_reason;
            else if (ev.type === 'error') {
              const t = ev.error && ev.error.type;
              throw erro(t === 'overloaded_error' || t === 'rate_limit_error' ? 'rate_limited' : 'server_unavailable', ev.error && ev.error.message, { text: texto });
            }
          }
        }
      } catch (e) {
        if (e && e.name === 'AbortError') throw erro('cancelled', 'cancelado', { text: texto });
        if (e && typeof e.code === 'string') throw e;
        throw erro('server_unavailable', 'a conexão caiu no meio', { text: texto });
      }
      break;
    }
    if (parou === 'refusal') throw erro('refused', 'recusado', { text: texto });
    if (!texto.trim()) throw erro('empty_completion', 'resposta vazia');
    return { text: texto, truncated: parou === 'max_tokens', modelTierApplied: tier };
  }

  // tira o JSON de dentro da resposta (aceita cerca de markdown e texto em volta)
  function extrairJSON(t) {
    t = String(t || '').trim();
    const tenta = s => { try { return { v: JSON.parse(s) }; } catch (e) { return null; } };
    let r = tenta(t); if (r) return r.v;
    const cerca = t.match(/```(?:json)?\s*([\s\S]*?)```/i); if (cerca && (r = tenta(cerca[1].trim()))) return r.v;
    const a = t.search(/[{[]/);
    if (a >= 0) { const fim = t[a] === '{' ? '}' : ']', b = t.lastIndexOf(fim); if (b > a && (r = tenta(t.slice(a, b + 1)))) return r.v; }
    return undefined;
  }
  sample.json = async (input, opts) => {
    const r = await sample(input, Object.assign({}, opts, { _json: true }));
    const v = extrairJSON(r.text);
    if (v === undefined) throw erro('invalid_json', 'resposta fora do formato', { text: r.text });
    return v;
  };
  sample.limits = async () => ({ images: { maxCount: IMG_MAX, maxInputBytes: 20 * 1024 * 1024, mediaTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] } });

  /* ---------- downloads ---------- */
  const downloads = {
    async save(o) {
      const blob = o.data instanceof Blob ? o.data : new Blob([String(o.data)], { type: 'application/json' });
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = o.filename || 'narrador.json'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      return { status: 'saved' };
    }
  };

  window.claude = {
    mcpDisponivel: false, // o app esconde o "Puxar tudo pelo link" (vidIQ) quando isto é false
    use: async nome => {
      if (nome === 'sample') { await garantirAcesso(); return sample; }
      if (nome === 'downloads') return downloads;
      return null; // user, db, mcp: o app segue com o salvamento no navegador
    }
  };
})();
