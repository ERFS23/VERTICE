# Formato do spec.json
Caminhos relativos à pasta do spec ou à biblioteca. Tela 1080x1920, tempos em segundos.

```json
{"video": "cortado.mp4", "sfx": "auto", "handle": "@serranoconteudo",
 "music": {"file": "trilha.mp3", "gain_db": -22},
 "camera": [{"t": 0, "zoom": 1.0, "push": 0.03}, {"t": 2.3, "zoom": 1.35, "focus": "face"},
            {"t": 4.4, "zoom": 1.0, "transition": "flash", "shake": 0.6}],
 "events": [
  {"type": "big", "t0": 0.2, "t1": 2.3, "text": "OLHA", "y": 560, "box": true},
  {"type": "words", "t0": 0.5, "t1": 2.2, "y": 1240, "words": [
    {"w": "o texto agora", "t": 0.5, "size": 104},
    {"w": "passa atrás", "t": 1.0, "size": 160, "font": "inter_preta", "color": "ouro", "style": "degrade"}]},
  {"type": "arc", "t0": 2.5, "t1": 4.3, "text": "gruda na cabeça", "accent": "cabeça"},
  {"type": "photos", "t0": 4.5, "t1": 6.9, "items": ["videos/a.mp4", "fotos/b.jpg", "print.png"], "y": 540, "behind": true},
  {"type": "handle", "outro": true, "t0": 15, "t1": 18, "text": "@serranoconteudo", "line": "me segue pra mais"}]}
```

## Comum a todos os eventos
- `t0`, `t1`, `x`, `y` (centro; em `words`, `y` é o topo da pilha), `scale`, `behind` (atrás da pessoa), `z` (ordem).
- `attach`: `cena` (padrão: anda com a câmera; x, y valem com ela parada), `tela` (fixo) ou `cabeca`
  (segue o rosto; x, y em larguras de rosto a partir do centro dele: `"y": -1.75` fica acima do cabelo).
- Inclinação 3D: `rx`, `ry`, `angle` em graus. `float: 1` flutua. `grow: 0.03` cresce devagar.
- Área livre dos botões do Instagram: y de 220 a 1540, x até 950.

## Câmera
`zoom` ≥ 1, `focus: "face"` ou `fx`/`fy` (0 a 1), `push` (avanço lento), `roll` (graus), `shake` (0 a 1).
Sem transição, desliza em `ease` segundos; `"cut": true` é corte seco; `transition`: flash, zoom, blur, whip, invert.

## Texto
Cores: ouro, branco, laranja, preto, vermelho, limao, azul, verde, roxo, rosa, cinza, creme ou `#RRGGBB`.
Fontes: `inter`, `inter_preta` (mais grossa), `inter_fina`, `anton` (condensada), `cursiva`.
`style`: liso, degrade, 3d, neon, vazado. Também `outline` (px), `depth` (px), `shine`, `wave` (px).
`by`: `palavra` ou `letra`, `step` = segundos entre elas. `leading` = espaço entre linhas, `align`: centro, esquerda, direita.
`anim` (entrada): desfoque, sobe, gira3d, pop, voa, cai, estica, maquina, desliza, corte.
`out` (saída): frente, sobe, cai, desfoque, gira3d, encolhe, corte.

| Tipo | Campos próprios |
|---|---|
| `words` | `words: [{w, t, size, color, font, style, anim, by, dx, dy}]`; `"junto": true` põe na mesma linha da anterior |
| `text` | `text` (quebra com `\n`), `size`, `accent` (palavras em destaque), `accent_color` |
| `big` | palavra gigante 3D atrás da pessoa, letra a letra; `box` = moldura tracejada |
| `arc` | arco sobre a cabeça (segue o rosto se não tiver `y`); `radius` |
| `curve` | `path`: onda, s, laco ou `[[x, y], ...]`; `flow` = px/s correndo |
| `counter` | `from`, `to`, `prefix`, `suffix`, `decimals`, `dur` |

## Mídia e elementos
| Tipo | Campos próprios |
|---|---|
| `photos` | `items` (foto ou vídeo), `layout`: fan (até 5), stack, grid (cursor passando), solo, orbit (gira em volta da pessoa); `labels`, `w`, `h`, `border` |
| `screen` | tela cheia: `file`, `enter`: cut, zoom, circle, slices, slide, glitch; `dark` (0 a 1), `start`, `speed` |
| `asset` | elemento 3D ou ícone: `file`, `size`, `anim`, `tint` (ícones), `to: [x, y]` viaja |
| `rain` | `file` (um ou lista), `n`, `size`, `dir`: cai ou sobe |
| `texture` | `file: "fundos/sobrepor_*.mp4"`, `opacity` |
| `cards` | grade 2x2 só com texto: `items`, `color` |
| `button` | `text`, `after`, `icon`, `click` (instante) |
| `badge` | estrela que vira quadrado: `text`, `color`, `color2`, `size`, `morph` (segundos depois de `t0`) |
| `notification` | `title`, `text`, `icon` |
| `checklist` | `items: [{text, t, ok}]` |
| `chart` | `kind`: bars ou line; `values`, `labels`, `color`. Só com número real |
| `cone` | bolinhas 3D em volta da pessoa: `color`, `r`, `h`, `rings` |
| `confetti`, `pixels` | `n`, `colors` / `color` |
| `swoosh` | traço de pincel: `shape`: arco, sublinha, circulo, seta ou pontos; `w`, `size`, `color` |
| `frame` | moldura de seleção; com `attach: "cabeca"` enquadra o rosto |
| `face_blocks` | rosto em faixas que deslizam; acha o rosto sozinho |
| `handle` | `outro: true` = fecho com @, `line`, `button`, `file` (fundo) ou `bg` (cor) |

## Som
`"sfx": "auto"`, ou lista: `{"som": "whoosh", "t": 4.4}` (classe do sfx-furion: ganho e pico já certos, não repete arquivo) e
`{"file": "x.wav", "t": 1, "peak": 0.15, "gain_db": -12}`. O pico cai em `t`. Voz e mixagem saem em −14 LUFS, pico até −1 dBTP.
