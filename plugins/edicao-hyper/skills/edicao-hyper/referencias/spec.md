# Formato do spec.json
Caminhos relativos à pasta do spec. Tela 1080x1920, tempos em segundos.

```json
{"video": "cortado.mp4",
 "camera": [{"t": 0, "zoom": 1.0, "transition": "blur"},
            {"t": 4.2, "zoom": 1.15, "push": 0.02, "fy": 0.35, "transition": "zoom"}],
 "events": [
   {"type": "big", "t0": 0.2, "t1": 2.0, "text": "OLHOS", "y": 640, "box": true},
   {"type": "text", "t0": 0.5, "t1": 2.0, "text": "quando eu disser isso", "y": 1400, "angle": 8, "glow": true},
   {"type": "arc", "t0": 2.0, "t1": 4.0, "text": "ninguém liga", "y": 300},
   {"type": "cards", "t0": 17, "t1": 21, "items": ["ITEM 1", "ITEM 2", "ITEM 3", "ITEM 4"]},
   {"type": "face_blocks", "t0": 15, "t1": 15.8, "box": [390, 600, 300, 320]}
 ],
 "sfx": [{"file": "sfx/whoosh.wav", "t": 0.2, "peak": 0.15, "gain_db": -12}]}
```
- `behind` (opcional): força atrás/na frente. Padrão: `big` e `cards` atrás, o resto na frente.
- `color`: ouro, branco, laranja, preto. `size`, `x`, `y` opcionais.
- `face_blocks.box` = [x, y, largura, altura] do rosto, medido num quadro extraído.
- `sfx.peak` = instante do pico dentro do arquivo; o pico cai em `t`. Ajustar `gain_db` por arquivo (voz em −14 LUFS).

## Palavra a palavra (o evento principal)
```json
{"type": "words", "t0": 0.3, "t1": 2.4, "x": 540, "y": 900, "angle": 0,
 "words": [{"w": "então", "t": 0.3, "size": 110}, {"w": "eu vou", "t": 0.55, "size": 150, "dx": -60},
           {"w": "te contar", "t": 0.9, "size": 200}]}
```
`t` de cada palavra vem da transcrição. Por palavra: `size`, `color`, `font` (`inter` ou `anton`), `dx`.
`behind: true` passa a pilha para trás da pessoa. `leading` controla a sobreposição das linhas.

## Outros
- `arc` aceita `accent` (trecho do texto em dourado).
- `{"type": "swoosh", "t0": 11.8, "t1": 13, "x": 540, "y": 1100}`: risco curvo dourado.
- `camera`: sem `transition`, o zoom desliza do valor anterior (`ease`, padrão 0,45 s); `"cut": true` é corte seco;
  `transition`: `flash`, `zoom` ou `blur`.
- `"music": {"file": "trilha.mp3", "gain_db": -22}` na raiz do spec.
