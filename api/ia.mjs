// Faz a ponte entre o Narrador e o motor de IA. A chave fica só aqui e só quem entrou com a senha usa.
// Motores: Anthropic (ANTHROPIC_API_KEY) ou Groq (GROQ_API_KEY). Com as duas, vale a Anthropic.
// A resposta volta em fluxo (SSE) no formato da Anthropic, pra o texto aparecer enquanto é escrito.
import { autorizado, json } from './_util.mjs';

const BASE = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');
const MODELOS = {
  complex: process.env.MODELO_MAXIMO || 'claude-opus-5-5',
  default: process.env.MODELO_PADRAO || 'claude-sonnet-5-5',
  quick: process.env.MODELO_RAPIDO || 'claude-haiku-5-5'
};
const GROQ = {
  base: (process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, ''),
  modelos: {
    complex: process.env.GROQ_MODELO_MAXIMO || 'llama-3.3-70b-versatile',
    default: process.env.GROQ_MODELO_PADRAO || 'llama-3.3-70b-versatile',
    quick: process.env.GROQ_MODELO_RAPIDO || 'llama-3.1-8b-instant'
  },
  visao: process.env.GROQ_MODELO_VISAO || 'meta-llama/llama-4-scout-17b-16e-instruct'
};
const LIMITE_CORPO = 4.2 * 1024 * 1024; // a Vercel recusa corpo acima de 4,5 MB
const TIPOS_OK = new Set(['text', 'image']);
const IMAGENS_OK = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

function mensagensValidas(m) {
  if (!Array.isArray(m) || !m.length || m.length > 40) return false;
  return m.every(x => x && (x.role === 'user' || x.role === 'assistant') && (
    typeof x.content === 'string' ||
    (Array.isArray(x.content) && x.content.length > 0 && x.content.length <= 24 && x.content.every(b => b && TIPOS_OK.has(b.type) && (
      b.type === 'text' ? typeof b.text === 'string' :
        b.source && b.source.type === 'base64' && IMAGENS_OK.has(b.source.media_type) && typeof b.source.data === 'string'
    )))
  ));
}

const sse = (tipo, dados) => `event: ${tipo}\ndata: ${JSON.stringify(Object.assign({ type: tipo }, dados))}\n\n`;

// Converte as mensagens (formato Anthropic) pro formato OpenAI usado pela Groq.
function paraGroq(corpo, modelo, maxTokens) {
  let temImagem = false;
  const msgs = [];
  if (typeof corpo.system === 'string' && corpo.system.trim()) msgs.push({ role: 'system', content: corpo.system.slice(0, 20000) });
  for (const m of corpo.messages) {
    if (typeof m.content === 'string') { msgs.push({ role: m.role, content: m.content }); continue; }
    temImagem = true;
    msgs.push({ role: m.role, content: m.content.map(b => b.type === 'text'
      ? { type: 'text', text: b.text }
      : { type: 'image_url', image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } }) });
  }
  return { model: temImagem ? GROQ.visao : modelo, messages: msgs, max_tokens: maxTokens, stream: true, temperature: 0.8 };
}

// Traduz o fluxo da Groq (chat.completions) pro fluxo de eventos da Anthropic que o site já entende.
function traduzir(corpoGroq) {
  const dec = new TextDecoder(), enc = new TextEncoder();
  let resto = '', parou = 'end_turn', fim = false;
  const saida = (ctl, blocos) => { for (const b of blocos) ctl.enqueue(enc.encode(b)); };
  return corpoGroq.pipeThrough(new TransformStream({
    transform(chunk, ctl) {
      resto += dec.decode(chunk, { stream: true });
      let i;
      while ((i = resto.indexOf('\n\n')) >= 0) {
        const bloco = resto.slice(0, i); resto = resto.slice(i + 2);
        const linha = bloco.split('\n').find(l => l.startsWith('data:'));
        if (!linha) continue;
        const txt = linha.slice(5).trim();
        if (txt === '[DONE]') { fim = true; continue; }
        let ev; try { ev = JSON.parse(txt); } catch (e) { continue; }
        if (ev.error) { saida(ctl, [sse('error', { error: { type: /rate/i.test(ev.error.type || '') ? 'rate_limit_error' : 'api_error', message: String(ev.error.message || '') } })]); continue; }
        const c = ev.choices && ev.choices[0];
        if (!c) continue;
        if (c.delta && c.delta.content) saida(ctl, [sse('content_block_delta', { index: 0, delta: { type: 'text_delta', text: c.delta.content } })]);
        if (c.finish_reason) parou = c.finish_reason === 'length' ? 'max_tokens' : 'end_turn';
      }
    },
    flush(ctl) { saida(ctl, [sse('message_delta', { delta: { stop_reason: parou } }), sse('message_stop', {})]); }
  }));
}

export default {
  async fetch(req) {
    if (req.method !== 'POST') return json({ erro: 'metodo' }, 405);
    if (!(await autorizado(req))) return json({ erro: 'nao_autorizado' }, 401);
    const chave = process.env.ANTHROPIC_API_KEY, chaveGroq = process.env.GROQ_API_KEY;
    if (!chave && !chaveGroq) return json({ erro: 'sem_chave' }, 500);
    if (+(req.headers.get('content-length') || 0) > LIMITE_CORPO) return json({ erro: 'grande_demais' }, 413);

    let corpo;
    try { corpo = await req.json(); } catch (e) { return json({ erro: 'json_invalido' }, 400); }
    if (!mensagensValidas(corpo.messages)) return json({ erro: 'mensagens_invalidas' }, 400);

    const tier = MODELOS[corpo.tier] ? corpo.tier : 'default';
    const pedido = {
      model: MODELOS[tier],
      max_tokens: Math.min(16000, Math.max(256, Math.floor(+corpo.max_tokens) || 8000)),
      messages: corpo.messages,
      stream: true
    };
    if (typeof corpo.system === 'string' && corpo.system.trim()) pedido.system = corpo.system.slice(0, 20000);

    let up;
    if (!chave) {
      const modeloG = GROQ.modelos[tier];
      try {
        up = await fetch(GROQ.base + '/chat/completions', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + chaveGroq },
          body: JSON.stringify(paraGroq(corpo, modeloG, pedido.max_tokens)),
          signal: req.signal
        });
      } catch (e) {
        return json({ erro: 'sem_conexao' }, 502);
      }
      if (!up.ok) {
        let e = {};
        try { e = (await up.json()).error || {}; } catch (x) { }
        return json({ erro: 'anthropic', status: up.status, tipo: String(e.type || e.code || ''), mensagem: String(e.message || '').slice(0, 400) }, 502);
      }
      return new Response(traduzir(up.body), {
        status: 200,
        headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no', 'x-modelo': modeloG }
      });
    }
    try {
      up = await fetch(BASE + '/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': chave, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(pedido),
        signal: req.signal
      });
    } catch (e) {
      return json({ erro: 'sem_conexao' }, 502);
    }
    if (!up.ok) {
      let e = {};
      try { e = (await up.json()).error || {}; } catch (x) { }
      return json({ erro: 'anthropic', status: up.status, tipo: String(e.type || ''), mensagem: String(e.message || '').slice(0, 400) }, 502);
    }
    return new Response(up.body, {
      status: 200,
      headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no', 'x-modelo': MODELOS[tier] }
    });
  }
};
