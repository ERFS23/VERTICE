"""Renderizador do modo de edição Hyper: texto atrás da pessoa, texto na frente, cards, zooms, SFX.
Uso: python render.py spec.json saida.mp4 [--preview]   (formato do spec: ver referencias/spec.md)"""
import json, math, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont, ImageOps

W, H, FPS = 1080, 1920, 30
FONTS = Path(__file__).resolve().parent.parent / 'fontes'
COLORS = {'ouro': (255, 184, 0), 'branco': (255, 255, 255), 'laranja': (245, 120, 20), 'preto': (10, 8, 6),
          'vermelho': (185, 0, 16), 'limao': (222, 240, 62)}
# cenários do visual Estúdio: (cor no centro, cor nas bordas, holofote)
BACKGROUNDS = {'branco': ((246, 245, 247), (218, 216, 220), False), 'preto': ((30, 30, 32), (2, 2, 3), True),
               'azul': ((24, 70, 140), (5, 18, 48), False), 'verde': ((128, 150, 112), (92, 112, 82), False),
               'oliva': ((122, 118, 76), (52, 50, 30), False)}


def font(name, size):
    if name == 'anton':
        return ImageFont.truetype(str(FONTS / 'Anton-Regular.ttf'), size)
    if name == 'cursiva':
        f = ImageFont.truetype(str(FONTS / 'DancingScript.ttf'), size)
        f.set_variation_by_name(b'Bold')
        return f
    f = ImageFont.truetype(str(FONTS / 'Inter.ttf'), size)
    f.set_variation_by_name(b'Bold')
    return f


def ease(t):
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3


def back(t):
    """Saída com leve 'passada do ponto' (pop)."""
    t = max(0.0, min(1.0, t))
    return 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2


def fade(img, k):
    if k < 0.999:
        img.putalpha(img.getchannel('A').point(lambda v: int(v * max(0.0, k))))
    return img


def place(layer, img, cx, cy, scale=1.0, angle=0.0, alpha=1.0):
    """Compõe um sprite centrado em (cx, cy)."""
    if alpha <= 0.01 or scale <= 0.01:
        return
    im = img.resize((max(1, int(img.width * scale)), max(1, int(img.height * scale))), Image.LANCZOS)
    if angle:
        im = im.rotate(angle, resample=Image.BICUBIC, expand=True)
    tmp = Image.new('RGBA', (W, H))
    tmp.paste(im, (int(cx - im.width / 2), int(cy - im.height / 2)))
    layer.alpha_composite(fade(tmp, alpha))


def text_sprite(text, size, color, face='anton', max_w=1000, depth=0, glow=False):
    """Texto em um sprite, com sombra suave e, se depth>0, extrusão 3D."""
    f = font(face, size)
    while f.getlength(text) > max_w and size > 20:
        size -= 4
        f = font(face, size)
    l, t, r, b = f.getbbox(text)
    pad = 40 + depth
    im = Image.new('RGBA', (r - l + pad * 2, b - t + pad * 2))
    xy = (pad - l, pad - t)
    sh = Image.new('RGBA', im.size)
    ImageDraw.Draw(sh).text((xy[0], xy[1] + 8), text, font=f, fill=(0, 0, 0, 170))
    im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(10)))
    d = ImageDraw.Draw(im)
    if glow:
        g = Image.new('RGBA', im.size)
        ImageDraw.Draw(g).text(xy, text, font=f, fill=color + (200,))
        im.alpha_composite(g.filter(ImageFilter.GaussianBlur(18)))
    for i in range(depth, 0, -2):
        d.text((xy[0] + i, xy[1] + i), text, font=f, fill=tuple(int(c * 0.45) for c in color) + (255,))
    d.text(xy, text, font=f, fill=color + (255,))
    if face == 'anton' and color == COLORS['ouro']:
        mask = Image.new('L', im.size)
        ImageDraw.Draw(mask).text(xy, text, font=f, fill=255)
        ramp = np.linspace(0, 1, im.height)[:, None, None]
        grad = np.array([255, 214, 40]) * (1 - ramp) + np.array([245, 140, 0]) * ramp
        fill = Image.fromarray(np.repeat(grad, im.width, axis=1).astype(np.uint8), 'RGB')
        im.paste(fill, (0, 0), mask)
    return im


class Event:
    def __init__(self, e):
        self.e = e
        self.t0, self.t1 = e['t0'], e['t1']
        self.kind = e['type']
        self.behind = e.get('behind', self.kind in ('big', 'cards'))
        self.color = COLORS[e.get('color', 'ouro' if self.kind == 'big' else 'branco')]
        self.sprites = None

    def active(self, t):
        return self.t0 <= t < self.t1

    def build(self):
        e, k = self.e, self.kind
        if k == 'big':
            self.sprites = [text_sprite(e['text'], e.get('size', 620), self.color, max_w=e.get('width', 1000), depth=14)]
        elif k == 'text':
            self.sprites = [text_sprite(e['text'], e.get('size', 96), self.color, e.get('font', 'inter'),
                                        e.get('width', 960), glow=e.get('glow', False))]
        elif k == 'arc':
            acc = e.get('accent', '')
            a0 = e['text'].find(acc) if acc else -1
            self.sprites = [text_sprite(c, e.get('size', 72), COLORS['ouro'] if a0 <= i < a0 + len(acc) and a0 >= 0
                                        else self.color, 'inter') if c.strip() else None
                            for i, c in enumerate(e['text'])]
        elif k == 'words':
            self.sprites = [text_sprite(w['w'], w.get('size', e.get('size', 110)), COLORS[w.get('color', 'branco')],
                                        w.get('font', 'inter'), e.get('width', 960)) for w in e['words']]
        elif k == 'swoosh':
            self.sprites = []
        elif k == 'cards':
            self.sprites = []
            for label in e['items']:
                im = Image.new('RGBA', (430, 270))
                ImageDraw.Draw(im).rounded_rectangle((0, 0, 429, 269), 40, fill=COLORS['laranja'] + (245,))
                t = text_sprite(label, 56, COLORS['branco'], 'inter', max_w=370)
                im.alpha_composite(t, ((430 - t.width) // 2, (270 - t.height) // 2))
                self.sprites.append(im)

    def draw(self, layer, t):
        if self.sprites is None:
            self.build()
        e, k = self.e, self.kind
        x, y = e.get('x', W // 2), e.get('y', 640 if k == 'big' else 1350)
        out = 1 - ease((t - (self.t1 - 0.18)) / 0.18)
        p = (t - self.t0) / e.get('in', 0.28)
        if k == 'big':
            s = 0.6 + 0.4 * back(p)
            place(layer, self.sprites[0], x, y, s * (1 + 0.03 * (t - self.t0)), e.get('angle', 0), ease(p) * out)
            if e.get('box'):
                sp = self.sprites[0]
                dashed_box(layer, x, y, sp.width * s - 40, sp.height * s - 40, ease(p) * out)
        elif k == 'text':
            place(layer, self.sprites[0], x, y + 60 * (1 - ease(p)), 0.85 + 0.15 * back(p), e.get('angle', 0),
                  ease(p) * out)
        elif k == 'words':
            # pilha: cada palavra entra no instante em que é dita, linhas sobrepostas
            cy = y
            for sp, w in zip(self.sprites, e['words']):
                h = sp.height - 80
                q = (t - w['t']) / 0.16
                if q > 0:
                    lx = x + w.get('dx', 0)
                    im = sp if q >= 1 else sp.filter(ImageFilter.GaussianBlur(14 * (1 - q)))
                    leave = 1 - out  # na saída, avança para a câmera
                    if leave > 0:
                        im = im.filter(ImageFilter.GaussianBlur(20 * leave))
                    place(layer, im, lx, cy + h / 2, 1 + 0.6 * (1 - ease(q)) + 0.5 * leave, e.get('angle', 0),
                          ease(q) * out)
                cy += h * e.get('leading', 1.0)
        elif k == 'pixels':
            rng = np.random.default_rng(int(t * 15))
            d = ImageDraw.Draw(layer)
            for _ in range(int(16 * (1 - ease((t - self.t0) / (self.t1 - self.t0))))):
                px, py = x + int(rng.integers(-9, 9)) * 44, y + int(rng.integers(-3, 3)) * 44
                d.rectangle((px, py, px + 44, py + 44), fill=self.color + (int(rng.integers(120, 255)),))
        elif k == 'swoosh':
            box = (x - 700, y - 260, x + 700, y + 700)
            end = 200 + 140 * ease((t - self.t0) / 0.35)
            ImageDraw.Draw(layer).arc(box, 200, end, fill=COLORS['ouro'] + (int(255 * out),), width=e.get('size', 16))
        elif k == 'arc':
            radius, n = e.get('radius', 520), len(self.sprites)
            widths = [font('inter', e.get('size', 72)).getlength(c) for c in e['text']]
            total, acc = sum(widths), 0.0
            for i, (sp, w) in enumerate(zip(self.sprites, widths)):
                a = (acc + w / 2 - total / 2) / radius
                acc += w
                q = (t - self.t0 - i * 0.025) / 0.18
                if sp is not None:
                    place(layer, sp, x + radius * math.sin(a), y + radius * (1 - math.cos(a)), 0.6 + 0.4 * back(q),
                          -math.degrees(a), ease(q) * out)
        elif k == 'cards':
            pos = []
            for i, sp in enumerate(self.sprites):
                cx, cy = 300 + 480 * (i % 2), e.get('y', 620) + 310 * (i // 2)
                pos.append((cx, cy))
                q = (t - self.t0 - i * 0.12) / 0.3
                hover = 1.07 if t >= self.click_time(i) and t < self.click_time(i) + 0.35 else 1.0
                im = sp if t >= self.click_time(i) else sp.filter(ImageFilter.GaussianBlur(5))
                place(layer, im, cx, cy, (0.5 + 0.5 * back(q)) * hover, 0, ease(q) * out)

    def click_time(self, i):
        start = self.t0 + 0.8
        return start + i * (self.t1 - start) / max(1, len(self.e['items']))

    def cursor(self, layer, t):
        """Cursor de mouse passando pelos cards (sempre na frente da pessoa)."""
        n = len(self.e['items'])
        pts = [(W * 0.85, H * 0.75)] + [(360 + 480 * (i % 2), self.e.get('y', 620) + 50 + 310 * (i // 2)) for i in range(n)]
        times = [self.t0 + 0.3] + [self.click_time(i) for i in range(n)]
        x, y = pts[-1]
        for i in range(len(times) - 1):
            if t < times[i + 1]:
                q = ease((t - times[i]) / max(0.01, times[i + 1] - times[i]))
                x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * q
                y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * q
                break
        d = ImageDraw.Draw(layer)
        d.polygon([(x, y), (x, y + 70), (x + 18, y + 54), (x + 32, y + 84), (x + 46, y + 77), (x + 32, y + 49),
                   (x + 54, y + 48)], fill=(255, 255, 255, 255), outline=(0, 0, 0, 255), width=4)


def dashed_box(layer, cx, cy, w, h, alpha):
    d = ImageDraw.Draw(layer)
    x0, y0, x1, y1 = cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2
    col = (255, 255, 255, int(220 * alpha))
    for x in np.arange(x0, x1, 34):
        for yy in (y0, y1):
            d.line((x, yy, min(x + 18, x1), yy), fill=col, width=4)
    for y in np.arange(y0, y1, 34):
        for xx in (x0, x1):
            d.line((xx, y, xx, min(y + 18, y1)), fill=col, width=4)


def backdrop(name, card):
    """Fundo de estúdio: degradê radial, holofote opcional e cartão de vidro atrás da pessoa."""
    inner, outer, spot = BACKGROUNDS[name]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    d = np.clip(np.hypot((xx - W / 2) / W, (yy - H * 0.42) / H) * 1.7, 0, 1)[..., None]
    bg = Image.fromarray((np.array(inner) * (1 - d) + np.array(outer) * d).astype(np.uint8), 'RGB').convert('RGBA')
    if spot:
        light = Image.new('RGBA', (W, H))
        dl = ImageDraw.Draw(light)
        dl.polygon([(W * 0.44, 0), (W * 0.56, 0), (W * 0.86, H * 0.82), (W * 0.14, H * 0.82)], fill=(255, 255, 255, 28))
        dl.ellipse((W * 0.08, H * 0.76, W * 0.92, H * 0.88), fill=(255, 255, 255, 70))
        bg.alpha_composite(light.filter(ImageFilter.GaussianBlur(45)))
    if card:
        glass = Image.new('RGBA', (W, H))
        ImageDraw.Draw(glass).rounded_rectangle((W * 0.19, H * 0.11, W * 0.81, H * 0.6), 90, fill=(255, 255, 255, 24),
                                                outline=(255, 255, 255, 60), width=3)
        ImageDraw.Draw(glass).rounded_rectangle((W * 0.43, H * 0.13, W * 0.57, H * 0.147), 16, fill=(255, 255, 255, 230))
        bg.alpha_composite(glass)
    return bg


def studio(frame, mask, bg, scene):
    """Pessoa recortada, reduzida e apoiada embaixo do cenário, com sombra no chão."""
    k = scene.get('scale', 0.8)
    person = frame.convert('RGBA')
    person.putalpha(mask)
    person = person.resize((int(W * k), int(H * k)), Image.LANCZOS)
    pos = ((W - person.width) // 2 + scene.get('dx', 0), H - person.height - scene.get('dy', 0))
    canvas = bg.copy()
    box = person.getchannel('A').point(lambda v: 255 if v > 128 else 0).getbbox()
    if box:
        shadow = Image.new('RGBA', (W, H))
        foot = pos[1] + box[3]
        ImageDraw.Draw(shadow).ellipse((pos[0] + box[0], foot - 30, pos[0] + box[2], foot + 40), fill=(0, 0, 0, 90))
        canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(28)))
    cut = Image.new('RGBA', (W, H))
    cut.paste(person, pos)
    return canvas, cut


def camera(frame, t, cuts):
    """Zoom animado (ease) do valor anterior ao novo, push-in lento e transições."""
    cur, prev_z = {'t': 0, 'zoom': 1.0}, 1.0
    for c in cuts:
        if c['t'] <= t:
            prev_z = cur.get('zoom', 1.0) + cur.get('push', 0.015) * (c['t'] - cur['t'])
            cur = c
    dt = t - cur['t']
    z = cur.get('zoom', 1.0) + cur.get('push', 0.015) * dt
    trans = cur.get('transition')
    if not trans:  # sem transição = movimento contínuo; "cut": true dá corte seco
        if not cur.get('cut'):
            z = prev_z + (z - prev_z) * ease(dt / cur.get('ease', 0.45))
    k = 1 - ease(dt / 0.25) if trans else 0.0
    if trans == 'zoom':
        z *= 1 + 0.25 * k
    z = max(1.0, z)
    if z > 1.001:
        cw, ch = W / z, H / z
        fx, fy = cur.get('fx', 0.5), cur.get('fy', 0.4)
        x0, y0 = (W - cw) * fx, (H - ch) * fy
        frame = frame.resize((W, H), Image.LANCZOS, box=(x0, y0, x0 + cw, y0 + ch))
    if k > 0.02 and trans != 'invert':
        frame = frame.filter(ImageFilter.GaussianBlur(18 * k))
        if trans == 'flash':
            frame = Image.blend(frame, Image.new('RGB', (W, H), (255, 250, 245)), 0.9 * k)
    return frame


def face_blocks(frame, e, t):
    """Blocos retangulares do rosto flutuando em paralaxe e voltando ao lugar."""
    p = (t - e['t0']) / (e['t1'] - e['t0'])
    amp = math.sin(math.pi * p)
    x, y, w, h = e['box']
    src = frame.copy()
    for i, (dx, dy) in enumerate([(-90, -40), (80, -10), (-60, 50), (70, 80)]):
        top = y + i * h // 4
        piece = src.crop((x, top, x + w, top + h // 4))
        nx, ny = int(x + dx * amp), int(top + dy * amp * (i % 2 + 0.5))
        ImageDraw.Draw(frame).rectangle((nx + 10, ny + 14, nx + w + 10, ny + h // 4 + 14), fill=(0, 0, 0))
        frame.paste(piece, (nx, ny))
        ImageDraw.Draw(frame).rectangle((nx, ny, nx + w, ny + h // 4), outline=(255, 255, 255), width=3)
    return frame


class Matte:
    """Máscara da pessoa (rembg). Suaviza no tempo para a borda não tremer."""

    def __init__(self):
        from rembg import new_session, remove
        self.session, self.remove, self.prev = new_session('u2net_human_seg'), remove, None

    def __call__(self, img):
        m = self.remove(img, session=self.session, only_mask=True).convert('L')
        if self.prev is not None and np.abs(np.asarray(m, np.int16) - np.asarray(self.prev, np.int16)).mean() < 12:
            m = Image.blend(self.prev, m, 0.65)
        self.prev = m
        return m.filter(ImageFilter.GaussianBlur(1.5))


def has_audio(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0',
                        path], capture_output=True, text=True, check=True)
    return bool(r.stdout.strip())


def duration(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
                       capture_output=True, text=True, check=True)
    return float(r.stdout)


def main():
    spec_path, out = Path(sys.argv[1]), sys.argv[2]
    preview = '--preview' in sys.argv
    spec = json.loads(spec_path.read_text(encoding='utf-8'))
    base = spec_path.parent
    video = str(base / spec['video'])
    events = [Event(e) for e in spec.get('events', [])]
    cuts = sorted(spec.get('camera', []), key=lambda c: c['t'])
    sfx = spec.get('sfx', [])
    for s in sfx:
        if not (base / s['file']).is_file():
            sys.exit(f"SFX não encontrado: {base / s['file']}")
    total = duration(video)
    scenes = sorted(spec.get('scenes', []), key=lambda c: c['t'])
    backgrounds = [backdrop(c['bg'], c.get('card', False)) for c in scenes]
    matte = Matte() if scenes or any(e.behind for e in events) else None

    dec = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', video, '-vf',
                            f'fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}',
                            '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-']
    voice = has_audio(video)
    if voice:
        cmd += ['-i', video]
    else:
        cmd += ['-f', 'lavfi', '-t', f'{total:.3f}', '-i', 'anullsrc=r=48000:cl=stereo']
    chains, labels = [], ['[1:a]']
    if spec.get('music'):
        m = spec['music']
        sfx = sfx + [{'file': m['file'], 't': 0, 'gain_db': m.get('gain_db', -22), 'loop': True}]
    for i, s in enumerate(sfx):
        cmd += (['-stream_loop', '-1'] if s.get('loop') else []) + ['-i', str(base / s['file'])]
        ms = max(0, int((s['t'] - s.get('peak', 0)) * 1000))
        chains.append(f"[{i + 2}:a]volume={s.get('gain_db', -12)}dB,adelay={ms}:all=1[s{i}]")
        labels.append(f'[s{i}]')
    chains.append(f"{''.join(labels)}amix=inputs={len(labels)}:duration=first:normalize=0"
                  + (',loudnorm=I=-14:TP=-1.0:LRA=11' if voice else '') + '[a]')
    cmd += ['-filter_complex', ';'.join(chains), '-map', '0:v', '-map', '[a]', '-c:v', 'libx264',
            '-crf', '26' if preview else '18', '-preset', 'veryfast' if preview else 'medium', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', f'{total:.3f}', '-movflags', '+faststart', out]
    enc = subprocess.Popen(cmd, stdin=subprocess.PIPE)

    n = 0
    while True:
        raw = dec.stdout.read(W * H * 3)
        if len(raw) < W * H * 3:
            break
        t = n / FPS
        frame = camera(Image.frombytes('RGB', (W, H), raw), t, cuts)
        act = [e for e in events if e.active(t)]
        for e in act:
            if e.kind == 'face_blocks':
                frame = face_blocks(frame, e.e, t)
        vis = [e for e in act if e.kind != 'face_blocks']
        idx = max((i for i, c in enumerate(scenes) if c['t'] <= t), default=None)
        behind = [e for e in vis if e.behind]
        if vis or idx is not None:
            comp, person = frame.convert('RGBA'), None
            if idx is not None:
                comp, person = studio(frame, matte(frame), backgrounds[idx], scenes[idx])
            if behind:
                layer = Image.new('RGBA', (W, H))
                for e in behind:
                    e.draw(layer, t)
                if person is None:  # recorta o gráfico onde há pessoa: ele "passa por trás"
                    layer.putalpha(ImageChops.multiply(layer.getchannel('A'), ImageChops.invert(matte(frame))))
                comp.alpha_composite(layer)
            if person is not None:
                comp.alpha_composite(person)
            front = Image.new('RGBA', (W, H))
            for e in vis:
                if not e.behind:
                    e.draw(front, t)
                if e.kind == 'cards':
                    e.cursor(front, t)
            comp.alpha_composite(front)
            frame = comp.convert('RGB')
        if any(c.get('transition') == 'invert' and 0 <= t - c['t'] < 0.12 for c in cuts):  # negativo na tela toda
            frame = ImageOps.invert(frame.convert('L')).convert('RGB')
        enc.stdin.write(frame.tobytes())
        n += 1
    enc.stdin.close()
    if enc.wait() != 0 or dec.wait() != 0:
        sys.exit('ffmpeg falhou (ver mensagens acima)')
    print(f'{out}: {n} quadros, {total:.2f}s')


if __name__ == '__main__':
    main()
