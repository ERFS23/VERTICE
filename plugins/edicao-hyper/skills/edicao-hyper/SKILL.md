---
name: edicao-hyper
description: Modo de edição Hyper do Elias para Reels/Shorts (texto 3D gigante atrás da pessoa, palavra a palavra, texto preso na cabeça, cartões de B-roll, selos, botões, elementos 3D, zooms e SFX). Use quando ele mandar um vídeo e pedir "edição Hyper", "igual àquele reel", "texto atrás de mim" citar a referência Hyper Visuals, ou pedir o estilo Estúdio (fundo trocado, como o reel das quatro telas).
---

# Edição Hyper

Estilo aprendido do reel instagram.com/reel/DhNBZDsSfpk (Hyper Visuals). Segundo modo, ao lado do Furion:
se o pedido for só "edita meu vídeo", pergunte qual dos dois.

Replicar a **linguagem de edição**, nunca a marca: sem logo, nome, slogan ou clientes do vídeo de referência.
O fecho usa o @ do Elias. Logo não é necessário.

## Dois visuais
- **Hyper** (padrão): fundo original, texto atrás e na frente. `referencias/estilo.md`.
- **Estúdio**: fundo trocado por cenário. `referencias/estudio.md`.

## Fluxo
1. Ler `referencias/estilo.md` e `referencias/spec.md`.
2. Transcrever com tempo por palavra (skill video-use, ou faster-whisper).
3. Cortar erros e pausas > 0,3 s **antes** de tudo (skill video-use). Os tempos do spec são os do vídeo cortado.
4. Escolher B-rolls e elementos na biblioteca (abaixo) pelas palavras da fala. Olhar a folha de contato antes de escolher.
5. Propor o roteiro visual em português (gancho, gigantes, cartões, SFX) e esperar o OK.
6. `pip install opencv-python-headless numpy pillow onnxruntime` (1ª vez). Escrever `spec.json`.
7. `python scripts/render.py spec.json quadros --preview --quadros 0.5,1.8,3.2` salva só essas imagens, em segundos.
   Ler os `AVISO` (texto fora da tela, em cima do rosto, palavra escondida pela pessoa) e olhar as imagens.
8. `python scripts/render.py spec.json preview.mp4 --preview`, folha de quadros, e o final sem `--preview`.

A primeira execução prepara recorte e cabeça (cerca de 5 s por segundo de vídeo) e guarda em `.cache_hyper/`; mudar o spec depois é rápido.
O final leva uns 4 s por segundo de vídeo em 4 núcleos.

## @ do perfil
Padrão: `@serranoconteudo` (é o do YouTube dele; confirmar uma vez se o do Instagram é igual).
Todo vídeo leva `"handle"` discreto na raiz do spec e fecho `{"type": "handle", "outro": true}`.

## Biblioteca de B-rolls e elementos
Pasta `biblioteca/` do repositório `erfs23/VERTICE` (branch `cesar/confident-darwin-n8b2nb` até ser mesclada na principal). O render acha sozinho se
estiver numa pasta acima do spec ou do plugin; senão, `EDICAO_BIBLIOTECA=/caminho/biblioteca`.
- `python biblioteca/baixar_videos.py [tema]` traz os vídeos e fotos (não ficam no git; precisa liberar `videos.pexels.com` na rede).
- `python biblioteca/buscar.py dinheiro --folha f.jpg` procura e gera folha de contato.
- Faltou tema: `vidiq_find_broll` (1 crédito por busca, avisar), e acrescentar em `videos.json`.
- Prints, fotos e vídeos dele valem mais que banco de imagem. Pessoa de banco nunca vira "cliente" nem depoimento.

## SFX
Plugin **sfx-furion** (68 arquivos com ganho e pico medidos). `"sfx": "auto"` aplica as regras dele; ou escolher por classe:
`{"som": "whoosh", "t": 4.2}`. Regras em `referencias/REGRAS_SFX.md` desse plugin. Silenciar objeção, emoção e CTA
(`"mute": true` no evento, ou lista manual). Nunca sintetizar SFX (ele já reprovou).

## Dose
Um elemento forte por vez. Por bloco de 2 a 4 s: uma palavra gigante **ou** cartões **ou** objeto 3D, mais a pilha de palavras.
Tela cheia de B-roll: 1 a 2 s, no máximo 25% do vídeo. O rosto dele é o principal.

## Gravação que ajuda
Pessoa centralizada, da cintura pra cima ou sentada, espaço acima da cabeça, luz boa no contorno, câmera parada,
nada na frente do corpo (tripé, planta e microfone confundem o recorte).

## Limites
- Recorte automático: objeto encostado na pessoa pode ficar ou sumir junto. Conferir nos quadros.
- Texto preso na cabeça segue posição, não a inclinação do rosto.
- Um rosto por vídeo: com duas pessoas, segue o maior.
- A fala inteira vira eventos `words` com os tempos da transcrição; não usar legenda de rodapé.
