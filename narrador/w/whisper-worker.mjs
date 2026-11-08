// Roda o Whisper fora da página, pra a tela não travar enquanto transcreve.
import { carregar, transcrever } from './whisper-core.mjs?v=2';

self.onmessage = async e => {
  const m = e.data || {};
  try {
    if (m.tipo === 'carregar') { await carregar(m.base, p => self.postMessage({ tipo: 'prog', p })); self.postMessage({ tipo: 'pronto' }); }
    else if (m.tipo === 'transcrever') { const segs = await transcrever(m.audio); self.postMessage({ tipo: 'feito', segs }); }
  } catch (err) { self.postMessage({ tipo: 'erro', msg: String((err && err.message) || err) }); }
};
self.postMessage({ tipo: 'vivo' });
