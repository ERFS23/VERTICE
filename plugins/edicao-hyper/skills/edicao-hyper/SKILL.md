---
name: edicao-hyper
description: Modo de edição Hyper do Elias para Reels/Shorts (texto gigante atrás da pessoa, tipografia em camadas, cards com cursor, zooms e SFX). Use quando ele mandar um vídeo e pedir "edição Hyper", "igual àquele reel", "texto atrás de mim" citar a referência Hyper Visuals, ou pedir o estilo Estúdio (fundo trocado, como o reel das quatro telas).
---

# Edição Hyper

Estilo aprendido do reel instagram.com/reel/DhNBZDsSfpk (Hyper Visuals). Segundo modo, ao lado do Furion:
se o pedido for só "edita meu vídeo", pergunte qual dos dois.

Replicar a **linguagem de edição**, nunca a marca: sem logo, nome, slogan ou clientes do vídeo de referência.
Outro e cards usam a marca do Elias ou o que ele disser no vídeo.

## Dois visuais
- **Hyper** (padrão): fundo original, texto atrás e na frente. `referencias/estilo.md`.
- **Estúdio**: fundo trocado por cenário desenhado. `referencias/estudio.md`.
Perguntar qual quando não estiver claro.

## Fluxo
1. Ler `referencias/estilo.md` e `referencias/spec.md`.
2. Transcrever o vídeo com tempo por palavra (skill video-use, ou faster-whisper).
3. Cortar erros e pausas > 0,3 s **antes** de tudo (skill video-use). Os tempos do spec são os do vídeo cortado.
4. Propor o roteiro visual em português (gancho, palavras gigantes, cards, SFX) e esperar o OK.
5. Escrever `spec.json` e rodar:
   `pip install "rembg[cpu]" pillow numpy` (1ª vez) e depois
   `python scripts/render.py spec.json preview.mp4 --preview`
6. Folha de quadros a 3 fps: texto legível? rosto livre? palavra gigante não ficou quase toda escondida?
7. Render final sem `--preview`, entregar.

## SFX
Procurar nesta ordem: biblioteca `sfx/` do modo Furion (se existir), conector vidIQ
(`vidiq_sound_effect_search`), arquivos que o Elias mandar. Não sintetizar (ele já reprovou).

## Gravação que ajuda o efeito
Pessoa centralizada, da cintura pra cima ou sentada, com espaço acima da cabeça, luz boa no contorno
e fundo que contraste com cabelo e roupa. Câmera parada.

## Limites
- Recorte automático: cabelo solto e mãos rápidas podem falhar na borda. Conferir no preview.
- Cerca de 0,5 s por quadro em CPU (30 s de vídeo ≈ 8 min).
- O renderizador não faz: cone de bolinhas, selo em estrela, texto ao longo de curva livre, entrada letra a letra, logo animado.
  Se o beat pedir, gerar o elemento à parte ou trocar por palavra gigante/card.
- A fala inteira vira eventos `words` com os tempos da transcrição; não usar legenda de rodapé.
