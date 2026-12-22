# Receita do estilo

Conferida quadro a quadro no reel de referência (28,4 s, 1080x1920, 30 fps) com a fala transcrita.
Os SFX não foram conferidos de ouvido: são sugestão.

## O que define o estilo, em ordem de importância
1. **Palavra a palavra:** quase tudo o que é dito aparece na tela no instante da fala, em grupos de 1–3 palavras,
   empilhadas com linhas sobrepostas. Entra grande e desfocada e assenta (~0,15 s); sai avançando para a câmera.
2. **Câmera viva:** aproxima e afasta a cada 1–3 s com easing (1,0 a 1,6). Aberto para texto grande embaixo,
   fechado para texto em arco na cabeça.
3. **Camadas:** palavra-chave condensada dourada em degradê ATRÁS da pessoa; frase em grotesca branca na frente.
4. **Estouro branco desfocado** (~0,2 s) nas 2 grandes viradas de bloco (aqui em 9,3 s e 19,0 s).
Cores: dourado `#FFB800` → `#F58C00`, branco, fundo quente. Uma legenda comum (tarja/rodapé) não existe.

## Estrutura da referência
| Tempo | Fala (beat) | Visual |
|---|---|---|
| 0,0–1,0 | "So I'm gonna" | fundo desfoca, pilha grande no centro, explode para a câmera |
| 1,0–2,2 | "look into your EYES when I say this" | 3 palavras espalhadas no topo + EYES gigante atrás com caixa tracejada + frase curva embaixo |
| 2,2–5,2 | "nobody cares about your brand until it stands out" | arco na cabeça (1 palavra dourada), condensada branca à esquerda, selo dourado, frase em curva |
| 5,2–9,3 | "you can have the best products..." | palavrinhas pequenas empilhadas + PRODUCTS e SERVICES atrás, à esquerda e direita |
| 9,3–14 | apresentação e promessa | flash; arco na cabeça; risco curvo; cone de bolinhas com texto inclinado |
| 14–17,2 | resultado | palavra gigante atrás entrando letra a letra |
| 17,2–19 | "trusted by the biggest brands" | blocos do rosto (olho, olho, boca) por ~1,5 s + BIGGEST BRANDS |
| 19–23 | nomes das marcas | flash; grade 2x2 atrás, card borrado até o cursor passar; sem texto |
| 23–26 | CTA | "DM US" gigante no topo atrás + pilha enorme branca à direita, na frente |
| 26–28,4 | fecho | fundo preto, logo acende e slogan em 2 linhas (usar a marca do Elias) |

## Regras
- Só uma palavra gigante por vez; a pessoa cobre no máximo ~40% dela.
- Nada na frente dos olhos e da boca.
- Durante prova (cards), sem texto: rosto e cards.
- Cards só com prova real. Nunca inventar clientes.
- Blocos do rosto no máximo 1 vez.

## Como fazer cada coisa
| Na referência | No spec |
|---|---|
| palavra a palavra | `words`; variar `size` e pôr 1 palavra por grupo em `degrade` |
| palavra gigante atrás | `big` (`box: true` no gancho) |
| arco na cabeça | `arc` com `accent` |
| cone de bolinhas | `cone` |
| selo dourado | `badge` com `color: "ouro"`, `text_color: "preto"` |
| frase em curva | `curve` |
| blocos do rosto | `face_blocks`, 0,8 a 1,5 s |
| grade com cursor | `photos` com `layout: "grid"`, ou `cards` |
| fecho | `handle` com `outro: true` |
