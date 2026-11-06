/* Whisper no navegador: transcreve o áudio do Reel com timestamps, sem servidor e sem créditos.
   Modelo onnx-community/whisper-base (q8) e o motor do onnxruntime ficam hospedados no próprio artefato,
   em pedaços de 12 MB (w/manifesto.json lista os pedaços). Só a biblioteca transformers.js vem do jsDelivr. */
const TJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5/dist/transformers.min.js';
const ORT_MJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5/dist/ort-wasm-simd-threaded.jsep.mjs';
const MODELO = 'whisper-base';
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
  const man = await (await fetch(base + 'manifesto.json')).json();
  const total = Object.values(man.arquivos).reduce((s, a) => s + a.bytes, 0);
  let feito = 0;
  const prog = n => { feito += n; onProg && onProg({ etapa: 'baixando', pct: Math.min(99, Math.round(feito / total * 100)), mb: Math.round(total / 1048576) }); };
  const T = await import(TJS);
  const { env, pipeline } = T;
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
  const ow = env.backends.onnx.wasm;
  ow.wasmPaths = { mjs: ORT_MJS };
  ow.wasmBinary = await baixar(base, man.arquivos['ort.wasm'], prog);
  ow.numThreads = 1; ow.proxy = false;
  pipe = await pipeline('automatic-speech-recognition', MODELO, { dtype: 'q8', device: 'wasm' });
  onProg && onProg({ etapa: 'pronto', pct: 100 });
}

// audio: Float32Array mono 16 kHz. Devolve [{inicio, fim, texto}] em segundos.
export async function transcrever(audio) {
  if (!pipe) throw new Error('modelo não carregado');
  const r = await pipe(audio, { language: 'portuguese', task: 'transcribe', return_timestamps: true, chunk_length_s: 30, stride_length_s: 5 });
  const dur = audio.length / 16000;
  return (r && Array.isArray(r.chunks) ? r.chunks : [])
    .map(c => ({ inicio: +(c.timestamp && c.timestamp[0]) || 0, fim: c.timestamp && c.timestamp[1] != null ? +c.timestamp[1] : dur, texto: String(c.text || '').trim() }))
    .filter(c => c.texto);
}
