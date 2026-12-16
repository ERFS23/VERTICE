// Faz a ponte entre o Narrador e a API da Anthropic. A chave fica só aqui (ANTHROPIC_API_KEY) e só quem
// entrou com a senha usa. A resposta volta em fluxo (SSE) pra o texto aparecer enquanto é escrito.
import { autorizado, json } from './_util.mjs';

const BASE = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');
const MODELOS = {
  complex: process.env.MODELO_MAXIMO || 'claude-opus-5-5',
  default: process.env.MODELO_PADRAO || 'claude-sonnet-5-5',
  quick: process.env.MODELO_RAPIDO || 'claude-haiku-5-5'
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

export default {
  async fetch(req) {
    if (req.method !== 'POST') return json({ erro: 'metodo' }, 405);
    if (!(await autorizado(req))) return json({ erro: 'nao_autorizado' }, 401);
    const chave = process.env.ANTHROPIC_API_KEY;
    if (!chave) return json({ erro: 'sem_chave' }, 500);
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
