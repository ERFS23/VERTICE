"""Renderizador dos modos Hyper e Estúdio.
Uso: python render.py spec.json saida.mp4 [--preview] [--quadros 1.2,3.5]
--preview: metade do tamanho, bem mais rápido. --quadros: só salva essas imagens (em segundos) para conferir.
Formato do spec: referencias/spec.md"""
import json, math, os, shutil, subprocess, sys, tempfile
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context
from pathlib import Path

import cv2
import numpy as np

import som
from analise import analisa, le_quadros, sonda
from elementos import Blocos, Texto, Contador, cria
from pintura import FPS, H, W, Midia, S, T, Tela, cor, lim, pose3d, proj, sai3, sai5, vaivem

TRANSICOES = (None, 'flash', 'zoom', 'blur', 'invert', 'whip')
# cenários do visual Estúdio: (cor no centro, cor nas bordas, holofote)
CENARIOS = {'branco': ('#F6F5F7', '#DAD8DC', False), 'preto': ('#1E1E20', '#020203', True), 'azul': ('#18468C', '#051230', False),
            'verde': ('#809670', '#5C7052', False), 'oliva': ('#7A764C', '#34321E', False), 'laranja': ('#FF8A2B', '#D9480A', False),
            'creme': ('#FBF6EA', '#E6DCC6', False), 'roxo': ('#5B2AC4', '#1C0A4A', False)}


def acha_biblioteca(base, spec):
    c = [base / spec['biblioteca']] if spec.get('biblioteca') else []
    c += [Path(os.environ['EDICAO_BIBLIOTECA'])] if os.environ.get('EDICAO_BIBLIOTECA') else []
    c += [p / 'biblioteca' for r in (base.resolve(), Path(__file__).resolve(), Path.cwd()) for p in [r, *r.parents]]
    return next((p for p in c if (p / 'index.json').is_file()), None)


class Contexto:
    def __init__(self, spec, base, info, E):
        self.spec, self.base, self.E = spec, base, E
        self.cabeca = info['cabeca']
        self.n = info['n']
        self.bib = acha_biblioteca(base, spec)
        self.cams = sorted(spec.get('camera', []), key=lambda c: c['t'])
        for c in self.cams:
            if c.get('transition') not in TRANSICOES:
                raise SystemExit(f"Transição desconhecida: {c['transition']}. Existem: {', '.join(TRANSICOES[1:])}")
        self.cenas = sorted(spec.get('scenes', []), key=lambda c: c['t'])
        self.alvo = [self.enquadra(c) for c in self.cams]

    def arquivo(self, nome):
        for r in (self.base, self.bib):
            if r and (r / nome).is_file():
                return r / nome
        dica = ' (rode biblioteca/baixar_videos.py)' if str(nome).startswith(('videos/', 'fotos/')) else ''
        raise SystemExit(f'Arquivo não encontrado: {nome}{dica}. Procurei em {self.base} e em {self.bib or "nenhuma biblioteca"}.')

    # ----- pessoa -----
    def cena(self, t):
        return max((i for i, c in enumerate(self.cenas) if c['t'] <= t), default=None)

    def pessoa(self, t):
        """Matriz que põe a pessoa no cenário (identidade no modo Hyper)."""
        i = self.cena(t)
        if i is None:
            return np.eye(3)
        c = self.cenas[i]
        k = c.get('scale', .8)
        y = 0
        if c.get('enter', True) and (t - c['t']) < .5:
            y = 260 * (1 - sai5((t - c['t']) / .5))
        return T((W - W * k) / 2 + c.get('dx', 0), H - H * k - c.get('dy', 0) + y) @ S(k)

    def rosto(self, t):
        """(centro x, centro y, largura) no mundo, já dentro do cenário."""
        if not self.cabeca:
            raise SystemExit('Não achei rosto no vídeo: não dá para usar attach "cabeca" nem focus "face".')
        i = min(max(int(t * FPS), 0), len(self.cabeca[0]) - 1)
        P = self.pessoa(t)
        x, y = proj(P, np.array([[self.cabeca[0][i], self.cabeca[1][i]]]))[0]
        return x, y, self.cabeca[2][i] * P[0, 0]

    # ----- câmera -----
    def enquadra(self, c):
        """Ponto do mundo que fica no centro da tela, e zoom."""
        z = max(1.0, c.get('zoom', 1.0))
        cw, ch = W / z, H / z
        if c.get('focus') == 'face':
            x, y, _ = self.rosto(c['t'] + .3)
            x0, y0 = x - cw / 2, y - ch * c.get('face_y', .38)
        else:
            x0, y0 = (W - cw) * c.get('fx', .5), (H - ch) * c.get('fy', .4)
        return z, x0 + cw / 2, y0 + ch / 2, c.get('roll', 0.0)

    def estado(self, t):
        ult = (1.0, W / 2, H / 2, 0.0)
        for c, a in zip(self.cams, self.alvo):
            if c['t'] > t:
                break
            q = 1.0 if c.get('cut') or c.get('transition') else vaivem((t - c['t']) / c.get('ease', .5))
            # o empurrão lento conta a partir do início desta câmera
            fim = (a[0] * (1 + c.get('push', .015) * (t - c['t'])), *a[1:])
            prox = next((d['t'] for d in self.cams if d['t'] > c['t']), None)
            if prox is not None and prox <= t:
                fim = (a[0] * (1 + c.get('push', .015) * (prox - c['t'])), *a[1:])
                q = 1.0 if q == 1.0 else vaivem((prox - c['t']) / c.get('ease', .5))
            ult = tuple(u + (f - u) * q for u, f in zip(ult, fim))
        return ult

    def camera(self, t):
        z, x, y, r = self.estado(t)
        cw, ch = W / z / 2, H / z / 2
        x, y = min(max(x, cw), W - cw), min(max(y, ch), H - ch)
        dx = dy = 0.0
        for c in self.cams:
            u = t - c['t']
            if c.get('transition') == 'zoom' and 0 <= u < .3:
                z *= 1 + .35 * (1 - sai5(u / .3))
            if c.get('transition') == 'whip' and 0 <= u < .3:
                dx += W * .9 * (1 - sai5(u / .3)) * c.get('dir', 1)
            if c.get('shake') and 0 <= u < .6:
                k = 34 * c['shake'] * math.exp(-7 * u)
                dx, dy, r = dx + k * math.sin(u * 71), dy + k * math.sin(u * 83 + 1), r + k * .04 * math.sin(u * 61 + 2)
                z *= 1 + .04 * c['shake'] * math.exp(-5 * u)
        a = math.radians(r)
        R = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])
        return T(W / 2 + dx, H / 2 + dy) @ R @ S(z * (1 + abs(math.sin(a)) * 1.6)) @ T(-x, -y)

    def assenta(self, t0, t1, t=None):
        """Instante em que a câmera já parou, dentro do mesmo plano: é nele que x, y do evento valem."""
        viradas = [c['t'] for c in self.cams if c.get('cut') or c.get('transition')]
        ini = max([t0] + [v for v in viradas if t is not None and v <= t])
        fim = min([t1] + [v for v in viradas if v > ini])
        return min(ini + .5, (ini + fim) / 2 if fim - ini < 1 else fim - .1)

    def escala_cabeca(self, ev):
        return 1 / self.estado(self.assenta(ev.t0, ev.t1))[0]

    def matriz(self, ev, t):
        if ev.espaco == 'tela':
            return np.eye(3)
        if ev.espaco == 'cabeca':
            return self.camera(t)
        r = self.assenta(ev.t0, ev.t1, t)
        z, x, y, a = self.estado(r)
        cw, ch = W / z / 2, H / z / 2
        x, y = min(max(x, cw), W - cw), min(max(y, ch), H - ch)
        C = self.camera(t)
        if ev.behind:                       # atrás mexe um pouco menos que a pessoa: dá profundidade
            C = C * .85 + (T(W / 2, H / 2) @ S(z) @ T(-x, -y)) * .15
        return C @ np.linalg.inv(T(W / 2, H / 2) @ S(z) @ T(-x, -y))


def cenario(c, ctx):
    if c['bg'] not in CENARIOS:
        return Midia(ctx.arquivo(c['bg']), W, H)
    a, b, luz = CENARIOS[c['bg']]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    d = np.clip(np.hypot((xx - W / 2) / W, (yy - H * .42) / H) * 1.7, 0, 1)[..., None]
    im = np.array(cor(a), np.float32) * (1 - d) + np.array(cor(b), np.float32) * d
    if luz:
        l = np.zeros((H, W), np.uint8)
        cv2.fillPoly(l, [np.array([(W * .44, 0), (W * .56, 0), (W * .86, H * .82), (W * .14, H * .82)], np.int32)], 28)
        cv2.ellipse(l, (W // 2, int(H * .82)), (int(W * .42), int(H * .06)), 0, 0, 360, 90, -1)
        im += cv2.GaussianBlur(l, (0, 0), 45)[..., None].astype(np.float32)
    im += np.random.default_rng(0).uniform(-.8, .8, (H, W, 1)).astype(np.float32)
    return np.clip(im, 0, 255).astype(np.uint8)


def desenha(tela, ev, t, ctx, passe=None):
    ev.passe = passe
    if hasattr(ev, 'pinta'):
        if passe != 'tras' or ev.behind:
            ev.pinta(tela, t)
    E = S(tela.E) @ ctx.matriz(ev, t)
    ant = {}
    if ev.sempre or t - ev.t0 < 1.3 or ev.t1 - t < .4:
        ant = {k: M for k, _, M, a, _, _ in ev.itens(t - 1 / 55) if a > .02}
    for k, sp, M, a, bl, modo in ev.itens(t):
        tela.cola(sp, E @ M, a, bl, E @ ant[k] if k in ant else None, modo)


class Render:
    def __init__(self, spec, base, info, E):
        self.ctx = ctx = Contexto(spec, base, info, E)
        self.E, self.w, self.h = E, int(W * E), int(H * E)
        self.info = info
        ev = [x for e in spec.get('events', []) for x in cria(e, ctx)]
        self.blocos = [e for e in ev if isinstance(e, Blocos)]
        self.ev = sorted((e for e in ev if not isinstance(e, Blocos)), key=lambda e: e.z)
        self.fundos = [cenario(c, ctx) for c in ctx.cenas]

    def quadro(self, q, m, t):
        ctx, E = self.ctx, S(self.E)
        q = q.copy()
        for b in self.blocos:
            if b.ativo(t):
                b.pinta_fundo(q, t)
        C, P, i = ctx.camera(t), ctx.pessoa(t), ctx.cena(t)
        A = E @ C @ P
        tam = (self.w, self.h)
        interp = cv2.INTER_CUBIC if A[0, 0] > 1.02 else cv2.INTER_LINEAR
        vivos = [e for e in self.ev if e.ativo(t)]
        tras = [e for e in vivos if e.behind or e.volta]
        frente = [e for e in vivos if not e.behind or e.volta]
        precisa = i is not None or tras
        if m is not None and precisa:
            mm = cv2.warpAffine(m, A[:2], tam, flags=cv2.INTER_LINEAR)
        if i is None:
            fr = cv2.warpAffine(q, A[:2], tam, flags=interp, borderMode=cv2.BORDER_REFLECT_101)
            comp = fr.copy() if tras else fr
        else:
            f = self.fundos[i]
            f = f.quadro(t - ctx.cenas[i]['t']) if isinstance(f, Midia) else f
            comp = cv2.warpAffine(f, (E @ C)[:2], tam, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            fr = cv2.warpAffine(self.limpa_borda(q, m), A[:2], tam, flags=interp, borderMode=cv2.BORDER_REPLICATE)
        tela = Tela(comp, self.E)
        if i is not None and ctx.cenas[i].get('card'):
            self.vidro(tela, E @ C)
        for e in tras:
            desenha(tela, e, t, ctx, 'tras')
        if i is not None:
            self.sombra(tela, mm)
        if precisa:
            a = cv2.merge([mm] * 3)
            comp = cv2.add(cv2.multiply(fr, a, scale=1 / 255), cv2.multiply(tela.a, 255 - a, scale=1 / 255))
        comp = self.transicao(comp, t)
        tela = Tela(comp, self.E)
        for e in frente:
            desenha(tela, e, t, ctx, 'frente')
        return self.virada(tela.a, t)

    @staticmethod
    def limpa_borda(q, m):
        """Troca a cor do fundo antigo que sobra no contorno do cabelo pela cor da própria pessoa."""
        k = (W // 4, H // 4)
        p, a = cv2.resize(q, k, interpolation=cv2.INTER_AREA).astype(np.float32), cv2.resize(m, k, interpolation=cv2.INTER_AREA).astype(np.float32) / 255
        a = np.clip((a - .9) * 10, 0, 1)
        num, den = cv2.GaussianBlur(p * a[..., None], (0, 0), 5), cv2.GaussianBlur(a, (0, 0), 5)[..., None]
        f = np.where(den > .004, num / np.maximum(den, 1e-4), p)
        f = cv2.resize(f, (W, H), interpolation=cv2.INTER_LINEAR)
        e = np.clip((m.astype(np.float32) / 255 - .75) * 5, 0, 1)[..., None]
        return (q * e + f * (1 - e)).astype(np.uint8)

    def sombra(self, tela, mm):
        ys = np.flatnonzero(mm.max(1) > 128)
        if not len(ys) or ys[-1] > self.h * .985:          # corte na borda de baixo: não há pé para fazer sombra
            return
        xs = np.flatnonzero(mm[max(0, ys[-1] - self.h // 12):ys[-1]].max(0) > 128)
        if len(xs):
            s = np.zeros((self.h, self.w), np.uint8)
            cv2.ellipse(s, (int(xs.mean()), int(ys[-1])), (int(np.ptp(xs) * .62) + 8, int(self.h * .014)), 0, 0, 360, 120, -1)
            s = cv2.GaussianBlur(s, (0, 0), 22 * self.E)
            tela.a[:] = cv2.multiply(tela.a, cv2.merge([255 - s] * 3), scale=1 / 255)

    def vidro(self, tela, A):
        from pintura import Sprite, ret
        if not hasattr(self, '_v'):
            self._v = Sprite.pil(ret(670, 940, 90, 'branco', .1, 'branco', 3))
        tela.cola(self._v, A @ T(W / 2, H * .36), .8)

    def transicao(self, a, t):
        for c in self.ctx.cams:
            u, tr = t - c['t'], c.get('transition')
            if not 0 <= u < .3:
                continue
            k = 1 - sai3(u / .28)
            if tr in ('flash', 'zoom', 'blur') and k > .03:
                a = cv2.GaussianBlur(a, (0, 0), .1 + (26 if tr == 'blur' else 15) * k * self.E)
            if tr == 'whip' and k > .05:
                n = int(230 * k * self.E) | 1
                a = cv2.blur(a, (n, 1))
        return a

    def virada(self, a, t):
        for c in self.ctx.cams:
            u, tr = t - c['t'], c.get('transition')
            if tr == 'flash' and 0 <= u < .3:
                a = cv2.addWeighted(a, 1, np.full_like(a, (240, 250, 255)), .95 * (1 - sai3(u / .28)), 0)
            if tr == 'invert' and 0 <= u < .12:
                a = cv2.cvtColor(255 - cv2.cvtColor(a, cv2.COLOR_BGR2GRAY), cv2.COLOR_GRAY2BGR)
        return a

    def usa_recorte(self):
        return bool(self.ctx.cenas) or any(e.behind or e.volta for e in self.ev)


def avisos(r):
    """Confere, no meio de cada texto, se saiu da tela, se tapou o rosto ou se a pessoa escondeu a palavra gigante."""
    ctx, out = r.ctx, []
    for e in r.ev:
        if not isinstance(e, (Texto, Contador)) or not getattr(e, 'caixa', None):
            continue
        t = min((e.t0 + e.t1) / 2 + .1, r.ctx.n / FPS - .05)
        nome = f"{e.e['type']} em {e.t0:g}s"
        x0, y0, x1, y1 = e.caixa
        if e.e['type'] in ('arc', 'curve'):
            c = np.array([(u['x'], u['y']) for u in e.un]) if e.e['type'] == 'arc' else None
            if c is None:
                continue
        else:
            c = np.array([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])
        p = proj(ctx.matriz(e, t) @ e.grupo(t), c)
        a, b = p.min(0), p.max(0)
        selo = next((h for h in r.ev if h.e['type'] == 'handle' and not h.e.get('outro') and h.ativo(t)), None)
        if selo and not e.behind and b[1] > selo.y - 45 and a[1] < selo.y + 45 and b[0] > W * .3 and a[0] < W * .7:
            out.append(f'{nome}: encosta no @ fixo (y {selo.y:.0f}); suba o texto ou mude handle.y')
        if a[0] < -8 or a[1] < -8 or b[0] > W + 8 or b[1] > H + 8:
            out.append(f'{nome}: passa da borda da tela (x {a[0]:.0f} a {b[0]:.0f}, y {a[1]:.0f} a {b[1]:.0f})')
        coberto = any(s.e['type'] in ('screen', 'handle') and s.z <= e.z and s.ativo(t) and not s.behind and s.e.get('outro', True) for s in r.ev)
        if ctx.cabeca and not e.behind and not coberto:
            cx, cy, l = ctx.rosto(t)
            (fx0, fy0), (fx1, fy1) = proj(ctx.camera(t), np.array([(cx - l * .42, cy - l * .3), (cx + l * .42, cy + l * .5)]))
            iw, ih = min(b[0], fx1) - max(a[0], fx0), min(b[1], fy1) - max(a[1], fy0)
            if iw > 0 and ih > 0 and iw * ih > .12 * (fx1 - fx0) * (fy1 - fy0):
                out.append(f'{nome}: está em cima dos olhos/boca')
        if e.behind and r.info['recorte'] and e.e['type'] in ('big', 'text', 'words'):
            m = next(le_quadros(r.info['recorte'], int(t * FPS), 1, W // 4, H // 4, True), None)
            if m is not None:
                mm = cv2.warpAffine(m, (S(.25) @ ctx.camera(t) @ ctx.pessoa(t) @ S(4))[:2], (W // 4, H // 4))
                j = mm[max(0, int(a[1] / 4)):int(b[1] / 4), max(0, int(a[0] / 4)):int(b[0] / 4)]
                if j.size and j.mean() / 255 > .55:
                    out.append(f'{nome}: a pessoa esconde {j.mean() / 2.55:.0f}% da palavra; suba ou mude de lugar')
    return out


def parte(args):
    spec, base, info, E, ini, fim, arq, preview = args
    cv2.setNumThreads(1)
    r = Render(spec, Path(base), info, E)
    enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{r.w}x{r.h}', '-r', str(FPS), '-i', '-',
                            '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-c:v', 'libx264', '-crf', '25' if preview else '17', '-preset', 'veryfast' if preview else 'medium',
                            '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-threads', '2', arq], stdin=subprocess.PIPE)
    mat = le_quadros(info['recorte'], ini, fim - ini, cinza=True) if r.usa_recorte() else None
    i = ini
    for q in le_quadros(info['base'], ini, fim - ini):
        enc.stdin.write(r.quadro(q, next(mat) if mat else None, i / FPS).tobytes())
        i += 1
    enc.stdin.close()
    if enc.wait() or i != fim:
        raise SystemExit(f'Falhou no trecho {ini}-{fim} (parou em {i})')
    return arq


def main():
    a = [x for x in sys.argv[1:] if not x.startswith('--')]
    if len(a) < 2:
        sys.exit(__doc__)
    preview = '--preview' in sys.argv
    fotos = None
    if '--quadros' in sys.argv:
        k = sys.argv.index('--quadros') + 1
        fotos = [float(x) for x in sys.argv[k].split(',')]
        a.remove(sys.argv[k])
    spec_path, saida = Path(a[0]), Path(a[1])
    spec, base = json.loads(spec_path.read_text(encoding='utf-8')), spec_path.parent
    video = base / spec['video']
    if not video.is_file():
        sys.exit(f'Vídeo não encontrado: {video}')
    ev = spec.setdefault('events', [])
    info = analisa(video, base)
    total = info['n'] / FPS
    if spec.get('handle'):
        h = spec['handle'] if isinstance(spec['handle'], dict) else dict(text=spec['handle'])
        fim = min([e['t0'] for e in ev if e['type'] == 'handle' and e.get('outro')] + [total + 1])
        ev.append({'type': 'handle', 't0': 0, 't1': fim, **h})
    E = .5 if preview else 1.0
    r = Render(spec, base, info, E)
    for x in avisos(r):
        print('AVISO', x)
    if fotos:
        saida.mkdir(parents=True, exist_ok=True)
        for t in fotos:
            i = min(int(t * FPS), info['n'] - 1)
            m = next(le_quadros(info['recorte'], i, 1, cinza=True)) if r.usa_recorte() else None
            cv2.imwrite(str(saida / f'q_{t:06.2f}.jpg'), r.quadro(next(le_quadros(info['base'], i, 1)), m, i / FPS))
        return print(f'{len(fotos)} quadros em {saida}')

    sfx = spec.get('sfx', [])
    if sfx == 'auto':
        sfx = som.automatico(ev, spec.get('camera', []))
    indice = som.acha_sfx(base, spec) if any('som' in s for s in sfx) else None
    sfx = som.resolve([s for s in sfx if s['t'] < total], base, indice)
    mus = spec.get('music')
    if mus:
        mus = (base / mus['file'], mus.get('gain_db', -22))
        if not mus[0].is_file():
            sys.exit(f'Música não encontrada: {mus[0]}')
    del r
    tmp = Path(tempfile.mkdtemp(prefix='hyper_'))
    try:
        nw = max(1, min(int(os.environ.get('HYPER_PROCESSOS', os.cpu_count() or 1)), info['n'] // 30 or 1))
        np_ = min(nw * 3, max(1, info['n'] // 30))
        lim_ = [round(k * info['n'] / np_) for k in range(np_ + 1)]
        tar = [(spec, str(base), info, E, x, y, str(tmp / f'p{k:03d}.mp4'), preview) for k, (x, y) in enumerate(zip(lim_, lim_[1:]))]
        with ProcessPoolExecutor(nw, mp_context=get_context('spawn')) as ex:
            partes = list(ex.map(parte, tar))
        (tmp / 'l.txt').write_text(''.join(f"file '{p}'\n" for p in partes))
        audio = tmp / 'a.m4a'
        som.monta(video, bool(sonda(video, 'stream=index', 'a').get('streams')), total, sfx, mus, audio)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(tmp / 'l.txt'), '-i', str(audio), '-map', '0:v', '-map', '1:a', '-c', 'copy',
                        '-t', f'{total:.4f}', '-movflags', '+faststart', str(saida)], check=True)
    finally:
        shutil.rmtree(tmp)
    m = som.mede(saida)
    print(f"{saida}: {info['n']} quadros, {total:.2f}s, {len(sfx)} SFX, {m['input_i']:.1f} LUFS, pico {m['input_tp']:.1f} dBTP")


if __name__ == '__main__':
    main()
