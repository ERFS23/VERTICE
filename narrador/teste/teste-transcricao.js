/* Teste da transcrição completa no "Adicionar viral": Whisper de verdade (arquivos em w/) + IA simulada pra descrição das cenas.
   Uso: node teste-transcricao.js <url da cópia publicada servida por http> <pasta do pacote @huggingface/transformers> <vídeo webm/mp4> */
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const fs = require('fs');
const [URL_APP, TJS, VIDEO] = process.argv.slice(2);
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FALHA') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
  const page = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const erros = []; page.on('pageerror', e => erros.push(e.message));
  await page.context().route('https://cdn.jsdelivr.net/**', r => { const f = r.request().url().split('/').pop(); r.fulfill({ body: fs.readFileSync(TJS + '/package/dist/' + f), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }); });
  await page.context().route('https://fonts.**', r => r.abort());
  await page.addInitScript(() => {
    window.__prompts = [];
    const sample = async () => ({ text: '{}' });
    sample.json = async (input, o) => {
      const s = String(input); window.__prompts.push({ s, imgs: o && o.images ? o.images.length : 0 });
      const m = s.match(/de ([\d.]+) s a ([\d.]+) s/);
      if (m) { const a = +m[1], z = +m[2], meio = (a + z) / 2; const f = (s.match(/\] (.+)/) || [])[1] || ''; return { partes: [{ inicio: a, fim: meio, fala: f, visual: 'Homem de camiseta preta fala para a câmera', tela: 'SPIN Selling em 60 segundos...' }, { inicio: meio, fim: z, fala: '', visual: 'Ele gesticula com a mão', tela: '' }] }; }
      return {};
    };
    sample.limits = async () => ({ images: { maxCount: 6, maxInputBytes: 20000000, mediaTypes: ['image/jpeg', 'image/png'] } });
    window.claude = { use: async n => (n === 'sample' ? sample : null) };
  });
  await page.goto(URL_APP);
  await page.waitForFunction(() => window.NDA && window.NDA.ui.ai === 'on');
  await page.evaluate(() => window.NDA.go('virais'));
  await page.click('[data-a="add-viral"]');
  await page.setInputFiles('#v-video', VIDEO);
  await page.waitForSelector('.txbox', { timeout: 30000 });
  ok(true, 'painel de transcrição aparece ao subir o vídeo');
  const viuBaixando = await page.waitForFunction(() => /Baixando o transcritor|Transcrevendo|Descrevendo/.test(document.querySelector('.txbox') ? document.querySelector('.txbox').textContent : ''), null, { timeout: 60000 }).then(() => true, () => false);
  ok(viuBaixando, 'mostra o progresso');
  ok(await page.locator('[data-a="salvar-viral"][disabled]').count() > 0, 'salvar espera a transcrição terminar');
  await page.waitForFunction(() => document.querySelector('.txlist'), null, { timeout: 300000 });
  const d = await page.evaluate(() => window.NDA.ui.modal.draft);
  ok(/^\[0:0\d\] .*João/m.test(d.roteiro || ''), 'Transcrição preenchida com os tempos: ' + String(d.roteiro).split('\n')[0]);
  ok(/O VÍDEO PARTE A PARTE/.test(d.assistido || '') && /VISUAL: /.test(d.assistido) && /FALA: "/.test(d.assistido), 'vídeo assistido com fala e visual por parte');
  ok(/SPIN Selling/.test(d.textoTela || ''), 'texto na tela preenchido');
  const ps = await page.evaluate(() => window.__prompts.filter(p => /assistindo um trecho/.test(p.s)));
  ok(ps.length >= 2 && ps.every(p => p.imgs > 0 && p.imgs <= 6), `descrição em ${ps.length} lotes de quadros, no limite de imagens`);
  ok(ps.some(p => /mostrar como que a gente pode/.test(p.s)), 'a fala do fim do vídeo chega na IA');
  ok(await page.locator('[data-a="copiar-txt"]', { hasText: 'Copiar transcrição' }).count() === 1, 'botão de copiar');
  ok(await page.locator('[data-a="salvar-viral"][disabled]').count() === 0, 'salvar liberado no fim');
  await page.locator('.txbox').scrollIntoViewIfNeeded(); await page.locator('.txbox').screenshot({ path: __dirname + '/shots/transcricao.png' });
  ok(!erros.length, 'sem erro na página: ' + erros.slice(0, 3).join(' | '));
  await b.close();
})();
