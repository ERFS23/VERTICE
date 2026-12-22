# Visual Estúdio

Segunda referência: instagram.com/reel/DgaG7PDI8bm (6,2 s, vitrine com 4 edições lado a lado, só música).
Usar quando pedirem "estilo estúdio", "fundo trocado" ou "igual ao reel das quatro telas".

## Linguagem
- Pessoa recortada sobre cenário liso, ocupando a metade de baixo, com sombra no chão. Muito respiro.
- Uma cor de destaque por cenário: branco + `vermelho`; preto com holofote + `limao`; azul + branco; verde + branco.
- Título no terço superior: linha pequena + palavra-chave enorme (`inter`), às vezes uma palavra `cursiva`.
  A cabeça pode cobrir a base da palavra (`behind: true`).
- Entradas: palavra a palavra, desfoque que assenta, blocos de pixel. Viradas: `invert` (negativo por um instante).
- Fotos/prints em cartões inclinados e ícones de interface como enfeite; telas só de gráfico entre as falas.
- Não replicar o selo "A" nem os textos da referência.

## Gravação
Corpo inteiro (ou sentado numa cadeira, pés no quadro), câmera parada, fundo liso de cor diferente da roupa.
Com enquadramento de meio corpo a pessoa parece flutuar: nesse caso usar `scale: 1` e `dy: 0`.

## Spec
```json
"scenes": [{"t": 0, "bg": "branco", "scale": 0.72}, {"t": 4, "bg": "preto", "card": true, "scale": 0.72}],
"events": [
  {"type": "words", "t0": 0.2, "t1": 3.8, "y": 260, "behind": true, "words": [
     {"w": "ninguém liga pro que você", "t": 0.2, "size": 58, "color": "preto"},
     {"w": "vende", "t": 0.9, "size": 320, "color": "vermelho"}]},
  {"type": "pixels", "t0": 0.9, "t1": 1.4, "x": 540, "y": 460, "color": "vermelho"}
]
```
`bg`: branco, creme, preto, azul, verde, oliva, laranja, roxo, ou um fundo animado (`"fundos/degrade_azul.mp4"`), foto ou vídeo.
`scale`, `dx`, `dy` posicionam a pessoa; `card` põe o cartão de vidro; `enter: false` tira a subida na troca.
`font: "cursiva"` numa palavra. `camera.transition: "invert"` nas viradas.

## Enfeites
`photos` (cartões inclinados), `badge`, `button`, `notification`, `asset` com `float`, e `screen` entre as falas (só gráfico).
