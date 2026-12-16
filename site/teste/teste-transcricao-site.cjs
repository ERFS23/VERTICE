/* Transcrição no site: o modelo vem do "Hugging Face" (aqui servido de uma pasta local com os mesmos caminhos) e a biblioteca do "jsDelivr".
   Uso: node site/teste/teste-transcricao-site.cjs <pasta com o modelo baixado> <pasta do pacote @huggingface/transformers> <video.webm> */
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs'); const path = require('node:path');
const [HF, TJS, VIDEO] = process.argv.slice(2);
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FALHA') + ' ' + m); if (!c) process.exitCode = 1; };
const raiz = path.resolve(__dirname, '../..');
(async () => {
  const { subir } = await import(path.join(__dirname, 'mock-anthropic.mjs'));
  const mock = await subir(4101);
  const srv = spawn(process.execPath, [path.join(raiz, 'site/dev-server.mjs')], { env: Object.assign({}, process.env, { PORT: '4100', ANTHROPIC_API_KEY: 'sk-teste', APP_PASSWORD: 's', ANTHROPIC_BASE_URL: 'http://127.0.0.1:4101' }), stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => srv.stdout.on('data', d => /Narrador em/.test(String(d)) && r()));
  const b = await chromium.launch();
  try {
    const page = await b.newPage({ viewport: { width: 1280, height: 900 } });
    const erros = []; page.on('pageerror', e => erros.push(e.message));
    const pedidos = [];
    await page.route('https://fonts.**', r => r.abort());
    await page.route('https://cdn.jsdelivr.net/**', r => r.fulfill({ body: fs.readFileSync(path.join(TJS, 'package/dist', r.request().url().split('/').pop())), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
    await page.route('https://huggingface.co/**', r => {
      const u = new URL(r.request().url()); pedidos.push(u.pathname);
      const rel = u.pathname.replace('/onnx-community/whisper-base/resolve/main/', '');
      const f = path.join(HF, rel);
      if (!u.pathname.includes('/resolve/main/') || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: 'nao', headers: { 'access-control-allow-origin': '*' } });
      r.fulfill({ body: fs.readFileSync(f), headers: { 'access-control-allow-origin': '*', 'content-type': 'application/octet-stream' } });
    });
    await page.goto('http://127.0.0.1:4100/'); await page.fill('#nd-senha', 's'); await page.click('#nd-entrar');
    await page.waitForFunction(() => window.NDA && window.NDA.ui.ai === 'on');
    await page.evaluate(() => window.NDA.go('virais'));
    await page.click('[data-a="add-viral"]');
    await page.setInputFiles('#v-video', VIDEO);
    await page.waitForSelector('.txbox', { timeout: 30000 });
    ok(true, 'painel de transcrição aparece ao subir o vídeo');
    await page.waitForFunction(() => document.querySelector('.txlist'), null, { timeout: 420000 });
    const d = await page.evaluate(() => window.NDA.ui.modal.draft);
    ok(/^\[0:00\] /m.test(d.roteiro || '') && /Jo[aã]o/i.test(d.roteiro || ''), 'Transcrição com tempos no formulário: ' + String(d.roteiro).split('\n').slice(0, 2).join(' | ').slice(0, 130));
    ok((d.roteiro.match(/^\[\d+:\d\d\]/gm) || []).length >= 8, 'vários trechos com tempo (' + (d.roteiro.match(/^\[\d+:\d\d\]/gm) || []).length + ')');
    ok(/O VÍDEO PARTE A PARTE/.test(d.assistido || ''), 'bloco do vídeo parte a parte preenchido');
    ok(pedidos.some(p => p.endsWith('encoder_model_quantized.onnx')) && pedidos.some(p => p.endsWith('decoder_model_merged_quantized.onnx')), 'modelo baixado do Hugging Face (sem pedaços do site)');
    ok(!erros.length, 'sem erro na página: ' + erros.slice(0, 3).join(' | '));
  } finally { await b.close(); srv.kill(); mock.close(); }
})().catch(e => { console.error('FALHA geral:', e); process.exit(1); });
