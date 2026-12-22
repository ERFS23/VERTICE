# Biblioteca de elementos

4.488 itens com etiqueta em português, para usar nas edições.

| Pasta | O que tem | Quantos | Licença |
|---|---|---|---|
| `videos/` | B-rolls verticais 1080x1920, sem áudio, até 8 s | 132 | Pexels (ver abaixo) |
| `fotos/` | uma foto tirada de cada B-roll | 132 | Pexels |
| `3d_animado/` | objetos 3D girando, fundo transparente, em loop | 40 | feitos aqui |
| `fundos/` | fundos animados em loop, e `sobrepor_*` (luz, poeira, riscos, grão) | 26 | feitos aqui |
| `3d/` | ícones 3D parados, fundo transparente | 1.954 | Fluent Emoji (MIT) e 3dicons (CC0) |
| `icones/` | ícones de linha brancos, dá para pintar | 2.204 | Lucide (ISC) |

## Usar
```
python baixar_videos.py             # traz videos/ e fotos/ (uns 5 min, 350 MB)
python baixar_videos.py justica     # só um tema
python buscar.py dinheiro -n 6      # procura em tudo
python buscar.py justica --folha folha.jpg   # folha de contato para olhar antes
```
Precisa de `ffmpeg` e `pip install pillow`. Temas de vídeo: ver `tags` em `videos.json`.

## Por que os vídeos não ficam no repositório
Este repositório é público e a licença do Pexels permite usar os vídeos nas edições, mas não redistribuí-los como coleção.
Por isso aqui ficam só os links (`videos.json`, com autor e página) e o script que baixa. O crédito ao autor é opcional.
Não usar as pessoas dos vídeos como se fossem clientes ou como se recomendassem o produto.

## Aumentar
- Vídeo novo: acrescentar um item em `videos.json`, rodar `baixar_videos.py` e `gerar/montar_indice.py`.
- Objeto 3D novo: acrescentar em `gerar/cena3d.html` e rodar `node gerar/gerar_3d.js PASTA_DO_THREE nome`.
- Fundo novo: acrescentar em `gerar/gerar_fundos.py`.

Licenças completas em `licencas/`.
