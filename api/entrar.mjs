// GET: diz se este navegador já entrou e se o servidor está configurado. POST: entra com a senha. DELETE: sai.
import { COOKIE, assinatura, autorizado, igual, https, json } from './_util.mjs';

const MES = 60 * 60 * 24 * 30;
const espera = ms => new Promise(r => setTimeout(r, ms));

export default {
  async fetch(req) {
    const senha = process.env.APP_PASSWORD || '';
    const cookie = (valor, idade) => `${COOKIE}=${valor}; Path=/; Max-Age=${idade}; HttpOnly; SameSite=Strict${https(req) ? '; Secure' : ''}`;

    if (req.method === 'GET') {
      return json({ ok: await autorizado(req), senha: !!senha, chave: !!(process.env.ANTHROPIC_API_KEY || process.env.GROQ_API_KEY) });
    }
    if (req.method === 'DELETE') return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
    if (req.method !== 'POST') return json({ erro: 'metodo' }, 405);
    if (!senha) return json({ erro: 'sem_senha_configurada' }, 500);

    let corpo = {};
    try { corpo = await req.json(); } catch (e) { }
    if (!igual(String(corpo.senha || ''), senha)) {
      await espera(700); // freia tentativa em série
      return json({ erro: 'senha_errada' }, 401);
    }
    return json({ ok: true }, 200, { 'set-cookie': cookie(await assinatura(senha), MES) });
  }
};
