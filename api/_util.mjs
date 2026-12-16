// Utilidades das funções da Vercel: senha de acesso (cookie assinado) e respostas JSON.
const enc = new TextEncoder();
export const COOKIE = 'nd_acesso';

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

// o cookie guarda uma assinatura da senha (nunca a senha). Trocar APP_PASSWORD derruba todas as sessões.
export async function assinatura(senha) {
  const chave = await crypto.subtle.importKey('raw', enc.encode(senha), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', chave, enc.encode('narrador-de-impacto:v1')));
}

// comparação em tempo constante
export function igual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function cookieDe(req, nome) {
  for (const p of (req.headers.get('cookie') || '').split(';')) {
    const i = p.indexOf('=');
    if (i > 0 && p.slice(0, i).trim() === nome) return p.slice(i + 1).trim();
  }
  return '';
}

// sem APP_PASSWORD configurada ninguém entra
export async function autorizado(req) {
  const senha = process.env.APP_PASSWORD;
  if (!senha) return false;
  return igual(cookieDe(req, COOKIE), await assinatura(senha));
}

export const https = req => (req.headers.get('x-forwarded-proto') || new URL(req.url).protocol.replace(':', '')) === 'https';

export const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra }
});
