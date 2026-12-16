/* Whisper no navegador: transcreve o áudio do Reel com timestamps, sem servidor e sem créditos.
   Modelo onnx-community/whisper-base (q8) e o motor do onnxruntime ficam hospedados no próprio artefato,
   em pedaços de 12 MB (w/manifesto.json lista os pedaços). Só a biblioteca transformers.js vem do jsDelivr. */
const TJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5/dist/transformers.min.js';
const ORT_MJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5/dist/ort-wasm-simd-threaded.jsep.mjs';
const MODELO = 'whisper-base';
const MODELO_HF = 'onnx-community/whisper-base';
const CACHE = 'narrador-whisper-v1';

let pipe = null;

// junta os pedaços de um arquivo; guarda no cache do navegador pra próxima vez não baixar de novo
async function baixar(base, info, prog) {
  let cache = null;
  try { cache = await caches.open(CACHE); } catch (e) { }
  const bufs = [];
  for (const p of info.partes) {
    const url = base + p + '?v=' + info.sha;
    let r = null;
    try { r = cache ? await cache.match(url) : null; } catch (e) { r = null; }
    if (!r) {
      r = await fetch(url);
      if (!r.ok) throw new Error('arquivo do modelo indisponível (' + r.status + ')');
      if (cache) { try { await cache.put(url, r.clone()); } catch (e) { } }
    }
    const b = await r.arrayBuffer();
    bufs.push(b); prog(b.byteLength);
  }
  const out = new Uint8Array(info.bytes); let o = 0;
  for (const b of bufs) { out.set(new Uint8Array(b), o); o += b.byteLength; }
  return out.buffer;
}

export async function carregar(base, onProg) {
  if (pipe) return;
  // dentro do claude.ai o modelo vem em pedaços hospedados no artefato (manifesto.json); no site da Vercel não há
  // manifesto e o modelo vem direto do Hugging Face (o navegador guarda no cache)
  let man = null;
  try { const r = await fetch(base + 'manifesto.json'); if (r.ok) man = await r.json(); } catch (e) { }
  const T = await import(TJS);
  const { env, pipeline } = T;
  const ow = env.backends.onnx.wasm;
  ow.numThreads = 1; ow.proxy = false;
  if (man) {
    const total = Object.values(man.arquivos).reduce((s, a) => s + a.bytes, 0);
    let feito = 0;
    const prog = n => { feito += n; onProg && onProg({ etapa: 'baixando', pct: Math.min(99, Math.round(feito / total * 100)), mb: Math.round(total / 1048576) }); };
    env.allowLocalModels = false; env.useBrowserCache = false; env.useFSCache = false;
    env.remoteHost = 'https://modelo.narrador/'; env.remotePathTemplate = '{model}/';
    const prontos = {};
    env.useCustomCache = true;
    env.customCache = {
      async match(k) {
        const key = String(k && k.url ? k.url : k);
        const nome = Object.keys(man.arquivos).find(n => n !== 'ort.wasm' && (key === n || key.endsWith('/' + n)));
        if (!nome) return undefined;
        if (!prontos[nome]) prontos[nome] = baixar(base, man.arquivos[nome], prog);
        const buf = await prontos[nome];
        return new Response(buf.slice(0), { status: 200, headers: { 'content-length': String(buf.byteLength) } });
      },
      async put() { }
    };
    ow.wasmPaths = { mjs: ORT_MJS };
    ow.wasmBinary = await baixar(base, man.arquivos['ort.wasm'], prog);
    pipe = await pipeline('automatic-speech-recognition', MODELO, { dtype: 'q8', device: 'wasm' });
  } else {
    const MB = 96, arq = {};
    env.allowLocalModels = false; env.useBrowserCache = true;
    pipe = await pipeline('automatic-speech-recognition', MODELO_HF, {
      dtype: 'q8', device: 'wasm',
      progress_callback: p => {
        if (!p || p.status !== 'progress' || !p.file) return;
        arq[p.file] = p.loaded || 0;
        const soma = Object.values(arq).reduce((a, b) => a + b, 0);
        onProg && onProg({ etapa: 'baixando', pct: Math.min(99, Math.round(soma / (MB * 1048576) * 100)), mb: MB });
      }
    });
  }
  // trecho sem fala (pausa, música) vira lista vazia de tokens e a transformers.js quebra ao montar os tempos: devolve texto vazio
  const tk = pipe.tokenizer, dec = tk.decode.bind(tk);
  tk.decode = (ids, a) => (Array.isArray(ids) && !ids.length ? '' : dec(ids, a));
  onProg && onProg({ etapa: 'pronto', pct: 100 });
}

// audio: Float32Array mono 16 kHz. Devolve [{inicio, fim, texto}] em segundos.
// O áudio é cortado em janelas de até 28 s, sempre no ponto mais silencioso perto do fim da janela
// (assim não corta palavra no meio), e cada janela passa sozinha pelo Whisper com os tempos.
// Isso evita o modo "chunk" da transformers.js, que perde trechos e quebra em pausas e música.
const OPC = { language: 'portuguese', task: 'transcribe' };
const SR = 16000;
const soRuido = t => /^[\[(（【♪*].*[\])）】♪*]$/.test(t) || /^(m[úu]sica|♪+)$/i.test(t);
const limpar = (r, dur, off) => (r && Array.isArray(r.chunks) ? r.chunks : [])
  .map(c => {
    const a = +(c.timestamp && c.timestamp[0]), b = c.timestamp && c.timestamp[1] != null ? +c.timestamp[1] : dur;
    return { inicio: off + Math.min(dur, isFinite(a) ? a : 0), fim: off + Math.min(dur, isFinite(b) ? b : dur), texto: String(c.text || '').trim() };
  })
  .filter(c => c.texto && !soRuido(c.texto));
function cortes(audio) {
  const MAX = 28 * SR, BUSCA = 6 * SR, PASSO = SR / 20, out = [];
  let ini = 0;
  while (audio.length - ini > MAX) {
    let melhor = ini + MAX, menor = Infinity;
    for (let c = ini + MAX - BUSCA; c <= ini + MAX - PASSO; c += PASSO) {
      let e = 0; for (let k = c; k < c + PASSO; k++) e += audio[k] * audio[k];
      if (e < menor) { menor = e; melhor = c + (PASSO >> 1); }
    }
    out.push([ini, melhor]); ini = melhor;
  }
  out.push([ini, audio.length]);
  return out;
}
export async function transcrever(audio) {
  if (!pipe) throw new Error('modelo não carregado');
  const out = []; let falhas = 0, ultimoErro = null;
  for (const [a, b] of cortes(audio)) {
    const p = audio.subarray(a, b), off = a / SR, pd = p.length / SR;
    if (pd < 0.4) continue;
    try { out.push(...limpar(await pipe(p, Object.assign({ return_timestamps: true }, OPC)), pd, off)); continue; } catch (e) { ultimoErro = e; }
    // se os tempos falharem nesta janela, ela vira um trecho só
    try { const r = await pipe(p, OPC); const t = String((r && r.text) || '').trim(); if (t && !soRuido(t)) out.push({ inicio: off, fim: off + pd, texto: t }); }
    catch (e) { falhas++; ultimoErro = e; }
  }
  if (!out.length && falhas) throw ultimoErro;
  return out;
}
