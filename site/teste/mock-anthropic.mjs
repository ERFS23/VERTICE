// Anthropic de mentira pra testar o site sem chave: responde em fluxo (SSE) e guarda o último pedido.
import { createServer } from 'node:http';
export function subir(porta) {
  const estado = { ultimo: null, chamadas: 0 };
  const srv = createServer(async (req, res) => {
    if (req.url === '/_ultimo') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(estado)); return; }
    const partes = []; for await (const c of req) partes.push(c);
    const corpo = JSON.parse(Buffer.concat(partes).toString() || '{}');
    estado.ultimo = { chave: req.headers['x-api-key'], versao: req.headers['anthropic-version'], corpo }; estado.chamadas++;
    const texto = JSON.stringify(corpo.messages);
    if (req.headers['x-api-key'] !== 'sk-teste') { res.writeHead(401, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })); return; }
    if (texto.includes('PEDIDO_429')) { res.writeHead(429, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } })); return; }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const ev = (t, d) => res.write(`event: ${t}\ndata: ${JSON.stringify(Object.assign({ type: t }, d))}\n\n`);
    ev('message_start', { message: { id: 'msg_1', role: 'assistant', model: corpo.model, content: [] } });
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    const pedeJson = !!corpo.system && /JSON/.test(corpo.system);
    const agente = texto.includes('AGENTE DE CRIAÇÃO DE CONTEÚDO');
    const partesTxt = agente ? ['```json\n{"resposta":"Oi, aqui é o agente. ', 'Montei o cartão.","acoes":[{"tipo":"memoria","categoria":"fato","texto":"Fato do teste do site"}]}\n```'] : pedeJson ? ['```json\n{"ok":', ' true, "modelo":"', corpo.model, '"}\n```'] : texto.includes('PEDIDO_CURTO') ? ['@@ABERTURA\n', 'Oi.'] : ['@@CABECALHO\n', 'Título: teste de fluxo\n', '@@ABERTURA\n', 'Gancho de teste.'];
    const pausa = texto.includes('PEDIDO_LENTO') ? 400 : 25;
    for (const p of partesTxt) { ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: p } }); await new Promise(r => setTimeout(r, pausa)); }
    ev('content_block_stop', { index: 0 });
    ev('message_delta', { delta: { stop_reason: texto.includes('PEDIDO_CORTADO') ? 'max_tokens' : 'end_turn' }, usage: { output_tokens: 9 } });
    ev('message_stop', {});
    res.end();
  });
  return new Promise(ok => srv.listen(porta, () => ok(srv)));
}
