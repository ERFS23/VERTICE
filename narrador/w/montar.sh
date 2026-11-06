#!/usr/bin/env bash
# Monta os arquivos do Whisper que o artefato hospeda em w/: baixa o modelo (onnx-community/whisper-base, q8)
# e o motor do onnxruntime da transformers.js, e corta tudo em pedaços .wasm de 12 MB (tipo binário que o artefato serve; o artefato aceita até 15 MB por arquivo).
# Uso: w/montar.sh <pasta de saída, normalmente a cópia publicada>/w
set -euo pipefail
OUT="${1:?pasta de saída}"; TJS=3.7.5; MOD=onnx-community/whisper-base
TMP="$(mktemp -d)"; mkdir -p "$OUT"
for f in config.json generation_config.json preprocessor_config.json tokenizer.json tokenizer_config.json onnx/encoder_model_quantized.onnx onnx/decoder_model_merged_quantized.onnx; do
  mkdir -p "$TMP/$(dirname "$f")"; curl -fsSL -o "$TMP/$f" "https://huggingface.co/$MOD/resolve/main/$f"
done
(cd "$TMP" && npm pack -q "@huggingface/transformers@$TJS" >/dev/null && tar xzf huggingface-transformers-$TJS.tgz package/dist/ort-wasm-simd-threaded.jsep.wasm && mv package/dist/ort-wasm-simd-threaded.jsep.wasm ort.wasm)
python3 - "$TMP" "$OUT" <<'PY'
import json, os, sys, hashlib
src, out = sys.argv[1], sys.argv[2]
PED = 12 * 1024 * 1024
man = {"versao": 1, "arquivos": {}}
for rel in ["config.json", "generation_config.json", "preprocessor_config.json", "tokenizer.json", "tokenizer_config.json",
            "onnx/encoder_model_quantized.onnx", "onnx/decoder_model_merged_quantized.onnx", "ort.wasm"]:
    dados = open(os.path.join(src, rel), "rb").read()
    nome = rel.replace("/", "__")
    partes = []
    for i in range(0, len(dados), PED):
        p = f"{nome}.p{i // PED}.wasm"
        open(os.path.join(out, p), "wb").write(dados[i:i + PED]); partes.append(p)
    man["arquivos"][rel] = {"partes": partes, "bytes": len(dados), "sha": hashlib.sha256(dados).hexdigest()[:16]}
json.dump(man, open(os.path.join(out, "manifesto.json"), "w"), indent=1)
print(sum(v["bytes"] for v in man["arquivos"].values()) // 1048576, "MB em", sum(len(v["partes"]) for v in man["arquivos"].values()), "pedaços")
PY
rm -rf "$TMP"
