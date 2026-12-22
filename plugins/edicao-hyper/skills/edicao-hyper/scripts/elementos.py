"""Todos os elementos animados. Cada um é função pura do tempo: itens(t) entrega (chave, sprite, matriz, alfa, desfoque, modo)."""
import math, random
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

from pintura import (FPS, H, W, Midia, Sprite, S, T, altura_caixa, cabe, cor, elemento, fonte, glifo, lim, mascara_ret, mola, passa, pose3d,
                     quica, ret, sai3, sai5, sombra_ret, tinge, vaivem)

ENTRADAS = ('desfoque', 'sobe', 'gira3d', 'pop', 'voa', 'cai', 'estica', 'maquina', 'desliza', 'corte')
SAIDAS = ('frente', 'sobe', 'cai', 'desfoque', 'gira3d', 'encolhe', 'corte')
DUR = dict(desfoque=.2, sobe=.38, gira3d=.5, pop=.34, voa=.55, cai=.6, estica=.36, maquina=.01, desliza=.4, corte=.01)


def entra(tipo, u, i, rng, tam):
    """Pose de uma letra/palavra u segundos depois de começar. Devolve (dx, dy, kwargs da pose, alfa, desfoque)."""
    q = u / DUR[tipo]
    if q <= 0:
        return None
    if q >= 1 and tipo not in ('pop', 'gira3d'):
        return 0, 0, {}, 1, 0
    if tipo == 'desfoque':
        e = sai3(q)
        return 0, 0, dict(s=1 + .7 * (1 - e)), e, 26 * (1 - e)
    if tipo == 'sobe':
        e = sai5(q)
        return 0, tam * .75 * (1 - e), dict(rz=6 * (1 - e)), lim(q * 3), 0
    if tipo == 'gira3d':
        e = mola(u * 1.5, 2.2, 6)
        return 0, tam * .22 * (1 - e), dict(rx=-95 * (1 - e)), lim(q * 4), 0
    if tipo == 'pop':
        e = mola(u * 1.6, 2.8, 6.5)
        return 0, 0, dict(s=max(.02, e)), lim(q * 5), 0
    if tipo == 'voa':
        e = sai5(q)
        a, d = rng.uniform(0, 2 * math.pi), rng.uniform(700, 1200)
        return math.cos(a) * d * (1 - e), math.sin(a) * d * (1 - e), dict(rz=rng.uniform(-160, 160) * (1 - e), ry=rng.uniform(-90, 90) * (1 - e), s=1 + 1.2 * (1 - e)), lim(q * 4), 0
    if tipo == 'cai':
        return 0, -900 * (1 - quica(q)), dict(rz=rng.uniform(-25, 25) * (1 - quica(q))), 1, 0
    if tipo == 'estica':
        e = passa(q, 2.2)
        return 0, tam * .36 * (1 - e), dict(sy=max(.02, e), sx=1.25 - .25 * e), lim(q * 5), 0
    if tipo == 'desliza':
        e = sai5(q)
        return -500 * (1 - e), 0, {}, lim(q * 3), 0


def vai(tipo, q, i, rng, tam):
    """Pose de saída, q de 0 a 1."""
    e = q * q
    if tipo == 'frente':
        return 0, 0, dict(s=1 + .9 * e), 1 - q ** 1.5, 24 * e
    if tipo == 'sobe':
        return 0, -tam * e, dict(rz=-5 * e), 1 - q, 0
    if tipo == 'cai':
        return rng.uniform(-120, 120) * q, 1500 * e, dict(rz=rng.uniform(-140, 140) * q), 1, 0
    if tipo == 'desfoque':
        return 0, 0, {}, 1 - q, 26 * q
    if tipo == 'gira3d':
        return 0, 0, dict(rx=92 * e), 1 - q ** 3, 0
    if tipo == 'encolhe':
        return 0, 0, dict(s=max(.02, 1 - passa(q, 0) if q < 1 else .02)), 1 - q ** 4, 0
    return 0, 0, {}, 1, 0


class Evento:
    tras = False
    z = 1
    volta = False              # dá a volta na pessoa: metade dos itens passa atrás, metade na frente
    passe = None
    sempre = False             # rastro de movimento durante a vida toda, não só na entrada e na saída
    texto = False              # entra na conferência de legibilidade

    def __init__(self, e, ctx):
        self.e, self.ctx = e, ctx
        self.t0, self.t1 = float(e['t0']), float(e['t1'])
        if self.t1 <= self.t0:
            raise SystemExit(f"Evento {e['type']} termina antes de começar ({self.t0} a {self.t1})")
        self.behind = e.get('behind', self.tras)
        self.z = e.get('z', self.z)
        self.espaco = e.get('attach', 'cena')
        if self.espaco not in ('cena', 'cabeca', 'tela'):
            raise SystemExit(f'attach desconhecido: {self.espaco}. Use cena, cabeca ou tela.')
        self.x, self.y = (e.get('x', 0), e.get('y', -1.2)) if self.espaco == 'cabeca' else (e.get('x', W / 2), e.get('y', self.y0()))
        self.monta()

    def y0(self):
        return H / 2

    def monta(self):
        pass

    def ativo(self, t):
        return self.t0 <= t < self.t1

    def saida(self, t, d=.22):
        """0 durante a vida, sobe até 1 nos últimos d segundos."""
        d = min(d, (self.t1 - self.t0) / 3)
        return lim((t - self.t1 + d) / d)

    def grupo(self, t):
        """Pose do conjunto: posição, inclinação 3D fixa e flutuação leve."""
        e, u = self.e, t - self.t0
        f = e.get('float', 0)
        x, y, k = self.x, self.y, 1
        if self.espaco == 'cabeca':                               # x, y em larguras de rosto a partir do centro da cabeça
            cx, cy = self.ctx.rosto(t)[:2]
            lr, k = self.ctx.rosto(self.ctx.assenta(self.t0, self.t1))[2], self.ctx.escala_cabeca(self)
            x, y = cx + x * lr, cy + y * lr
        return pose3d(x, y + 12 * f * math.sin(u * 2.1), k * e.get('scale', 1) * (1 + e.get('grow', 0) * u),
                      e.get('rx', 0) + 5 * f * math.sin(u * 1.7), e.get('ry', 0) + 8 * f * math.sin(u * 1.3 + 1), e.get('angle', 0) + 1.5 * f * math.sin(u * 1.9 + 2))

    def arq(self, nome):
        return self.ctx.arquivo(nome)


# ================= texto =================
class Texto(Evento):
    """Base de todo texto: linhas de palavras, cada uma no seu tempo, por palavra ou por letra."""
    texto = sempre = True
    padrao = dict(font='inter', size=96, color='branco', style='liso', anim='desfoque', out='frente', by='palavra', step=None, width=960, depth=0)

    def op(self, w, k):
        v = w.get(k, self.e.get(k, self.padrao.get(k)))
        return (.03 if self.op(w, 'by') == 'letra' else .06) if k == 'step' and v is None else v

    def linhas(self):
        """[[{w, t, ...}, ...], ...]"""
        t, out = self.t0, []
        for l in self.e['text'].split('\n'):
            out.append([])
            for p in l.split():
                out[-1].append(dict(w=p, t=t))
                t += self.op({}, 'step') * (len(p) if self.op({}, 'by') == 'letra' else 1.6)
        ac = self.e.get('accent')
        if ac:
            alvo = ac.lower().split()
            for l in out:
                for w in l:
                    if w['w'].lower().strip('.,!?:') in alvo:
                        w['color'] = self.e.get('accent_color', 'ouro')
        return out

    def monta(self):
        e, self.un = self.e, []
        if self.op({}, 'anim') not in ENTRADAS or self.op({}, 'out') not in SAIDAS:
            raise SystemExit(f"Animação desconhecida em {e['type']}. Entradas: {', '.join(ENTRADAS)}. Saídas: {', '.join(SAIDAS)}.")
        lead, y, self.caixa = e.get('leading', 1.0), 0.0, [0, 0, 0, 0]
        met, larg_max = [], self.op({}, 'width')
        for l in self.linhas():
            if not l:
                continue
            tams = [self.op(w, 'size') for w in l]
            esp = [fonte(self.op(w, 'font'), s).getlength(' ') * (1.6 if self.op(w, 'font') == 'anton' else 1) for w, s in zip(l, tams)]
            tot = sum(fonte(self.op(w, 'font'), s).getlength(w['w']) for w, s in zip(l, tams)) + sum(esp[1:])
            k = min(1, larg_max / tot)
            tams = [max(16, int(s * k)) for s in tams]
            met.append((l, tams, [x * k for x in esp], max(altura_caixa(self.op(w, 'font'), s) for w, s in zip(l, tams)), max(tams)))
        alt = sum(m[3] for m in met) + sum(m[4] * .2 * lead for m in met[:-1])
        y = 0 if self.topo else -alt / 2
        for l, tams, esp, cap, tm in met:
            larg = [fonte(self.op(w, 'font'), s).getlength(w['w']) for w, s in zip(l, tams)]
            tot = sum(larg) + sum(esp[1:])
            al = e.get('align', 'centro')
            x = {'centro': -tot / 2, 'esquerda': 0, 'direita': -tot}[al]
            for j, (w, s, lw) in enumerate(zip(l, tams, larg)):
                x += esp[j] if j else 0
                self.palavra(w, s, x + w.get('dx', 0), y + cap - altura_caixa(self.op(w, 'font'), s) / 2 + w.get('dy', 0), lw)
                x += lw
            y += cap + tm * .2 * lead
        if self.un:
            self.caixa = [min(u['x'] - u['l'] / 2 for u in self.un), min(u['y'] - u['tam'] * .4 for u in self.un),
                          max(u['x'] + u['l'] / 2 for u in self.un), max(u['y'] + u['tam'] * .4 for u in self.un)]

    topo = False

    def palavra(self, w, s, x, y, lw):
        f, nome = fonte(self.op(w, 'font'), s), self.op(w, 'font')
        estilo, prof = self.op(w, 'style'), self.op(w, 'depth')
        if estilo == '3d' and not prof:
            prof = max(6, s // 28)
        por = self.op(w, 'by')
        partes = [(c, f.getlength(w['w'][:i]), f.getlength(c)) for i, c in enumerate(w['w'])] if por == 'letra' else [(w['w'], 0, lw)]
        for k, (c, ox, l) in enumerate(partes):
            face, somb, neon = glifo(c, nome, s, self.op(w, 'color'), estilo, prof, self.op(w, 'outline') or 0)
            self.un.append(dict(face=face, somb=somb, neon=neon, x=x + ox + l / 2, y=y, t=w['t'] + k * self.op(w, 'step') * (por == 'letra'), l=l, tam=s, rz=0,
                                anim=self.op(w, 'anim'), rng=(self.t0, len(self.un)), i=len(self.un),
                                escuro=sum(cor(self.op(w, 'color'))) < 150))

    def itens(self, t):
        G, sq, saem = self.grupo(t), self.saida(t, .26), self.op({}, 'out')
        onda, camadas = self.e.get('wave', 0), ([], [], [])
        for u in self.un:
            r = random.Random(str(u['rng']))
            p = entra(u['anim'], t - u['t'], u['i'], r, u['tam'])
            if p is None:
                continue
            dx, dy, kw, al, bl = p
            if sq > 0:
                a, b, k2, al2, bl2 = vai(saem, sq, u['i'], r, u['tam'])
                dx, dy, al, bl = dx + a, dy + b, al * al2, bl + bl2
                kw = {**kw, **k2}
            if onda:
                dy += onda * math.sin((t - self.t0) * 4.5 - u['i'] * .55)
            kw['rz'] = kw.get('rz', 0) + u['rz']
            M = G @ pose3d(u['x'] + dx, u['y'] + dy, **kw)
            camadas[0].append((('s', u['i']), u['somb'], M, al * self.e.get('shadow', 0 if u['escuro'] else 1), bl, None))
            if u['neon'] is not None:
                pisca = 1 if t - u['t'] > .35 else (.35 if int((t - u['t']) * 24) % 3 == 1 else 1)
                camadas[1].append((('n', u['i']), u['neon'], M, al * pisca, bl, 'soma'))
            camadas[2].append((('f', u['i']), u['face'], M, al, bl, None))
            b = self.brilho(u, t)
            if b is not None:
                camadas[2].append((('b', u['i']), b, M, al * (1 - sq), 0, 'soma'))
        for c in camadas:
            yield from c

    def brilho(self, u, t):
        """Faixa de luz que atravessa a palavra."""
        if not self.e.get('shine', self.op({}, 'style') in ('3d', 'degrade') and u['tam'] > 200):
            return None
        q = (t - self.t0 - .55) % 2.6 / .6
        if not 0 < q < 1 or t < self.t0 + .55:
            return None
        sp = u['face']
        x0, x1 = self.caixa[0], self.caixa[2]
        pos = x0 - 250 + (x1 - x0 + 500) * q
        X = np.arange(sp.w, dtype=np.float32)[None] - sp.w / 2 + u['x']
        Y = np.arange(sp.h, dtype=np.float32)[:, None] - sp.h / 2
        g = np.exp(-((X + Y * .35 - pos) / 55) ** 2) * .75
        if g.max() < .02:
            return None
        lum = sp.a[..., :3].max(2) > 60                    # não acende a lateral escura
        v = (g * sp.a[..., 3] * lum).astype(np.uint8)
        return Sprite(cv2.merge([v] * 4), premult=True)


class Palavras(Texto):
    """Pilha palavra a palavra: cada entrada de words é uma linha e entra quando é dita. y é o topo da pilha."""
    padrao = {**Texto.padrao, 'size': 110}
    topo = True

    def linhas(self):
        out = []
        for w in self.e['words']:
            if w.get('junto') and out:
                out[-1].append(w)
            else:
                out.append([w])
        return out

    def y0(self):
        return 1250


class Gigante(Texto):
    """Palavra enorme atrás da pessoa."""
    padrao = {**Texto.padrao, 'font': 'anton', 'size': 620, 'color': 'ouro', 'style': '3d', 'anim': 'gira3d', 'out': 'frente', 'by': 'letra', 'step': .045, 'width': 1010}
    tras = True

    def y0(self):
        return 640

    def itens(self, t):
        yield from super().itens(t)
        if self.e.get('box'):
            q = sai3((t - self.t0 - .25) / .35)
            if q > 0:
                x0, y0, x1, y1 = self.caixa
                yield from cantos(self.grupo(t), (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0 + 50) * (1.25 - .25 * q), (y1 - y0 + 70) * (1.25 - .25 * q), q * (1 - self.saida(t)))


class Arco(Texto):
    """Texto em curva sobre a cabeça. Por padrão preso à cabeça: x, y são deslocamentos em larguras de rosto."""
    padrao = {**Texto.padrao, 'size': 74, 'by': 'letra', 'anim': 'pop', 'step': .022, 'out': 'desfoque', 'width': 5000}

    def __init__(self, e, ctx):
        e = dict(e)
        e.setdefault('attach', 'cabeca' if ctx.cabeca and 'y' not in e else 'cena')
        super().__init__(e, ctx)

    def y0(self):
        return 340

    def monta(self):
        super().monta()
        R = self.e.get('radius', 480)
        for u in self.un:
            a = u['x'] / R
            u['x'], u['y'], u['rz'] = R * math.sin(a), u['y'] + R * (1 - math.cos(a)), math.degrees(a)


class Curva(Texto):
    """Texto correndo por uma curva livre: path = lista de [x, y] na tela, ou onda / laco / s. flow = pixels por segundo."""
    padrao = {**Texto.padrao, 'size': 84, 'by': 'letra', 'anim': 'sobe', 'step': .02, 'out': 'desfoque', 'width': 9000}
    PRONTAS = dict(onda=[[60, 1250], [300, 1120], [540, 1250], [780, 1380], [1020, 1250]], s=[[60, 1500], [380, 1470], [680, 1240], [1020, 1200]],
                   laco=[[40, 1420], [420, 1380], [700, 1180], [540, 1020], [400, 1200], [640, 1400], [1040, 1340]])

    def monta(self):
        self.x = self.y = 0
        super().monta()
        p = self.e.get('path', 'onda')
        P = np.array(self.PRONTAS[p] if isinstance(p, str) else p, float)
        P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])            # Catmull-Rom
        q = []
        for i in range(1, len(P) - 2):
            s = np.linspace(0, 1, 60, endpoint=False)[:, None]
            a, b, c, d = P[i - 1:i + 3]
            q.append(.5 * (2 * b + (c - a) * s + (2 * a - 5 * b + 4 * c - d) * s ** 2 + (3 * b - a - 3 * c + d) * s ** 3))
        self.P = np.vstack(q + [P[-2:-1]])
        self.L = np.r_[0, np.cumsum(np.hypot(*np.diff(self.P, axis=0).T))]
        for u in self.un:
            u['s'] = u['x'] + self.L[-1] / 2
        compr = max(u['x'] + u['l'] / 2 for u in self.un) * 2 if self.un else 0
        if not self.e.get('flow') and compr > self.L[-1] * .95:         # não cabe na curva: diminui a letra
            self.e = {**self.e, 'size': int(self.op({}, 'size') * self.L[-1] * .94 / compr)}
            self.monta()

    def itens(self, t):
        for u in self.un:
            s = u['s'] + self.e.get('flow', 0) * (t - self.t0)
            x, y = np.interp(s, self.L, self.P[:, 0]), np.interp(s, self.L, self.P[:, 1])
            x2, y2 = np.interp(s + 12, self.L, self.P[:, 0]), np.interp(s + 12, self.L, self.P[:, 1])
            x1, y1 = np.interp(s - 12, self.L, self.P[:, 0]), np.interp(s - 12, self.L, self.P[:, 1])
            a = math.atan2(y2 - y1, x2 - x1)
            u['x'], u['y'], u['rz'] = x, y, math.degrees(a)
            fora = max(0, -s, s - self.L[-1])
            u['t_'] = fora
        for it in super().itens(t):
            fora = self.un[it[0][1]]['t_']
            yield it if not fora else (*it[:3], 0, *it[4:])


class Contador(Evento):
    """Número correndo de from até to."""
    texto = True

    def y0(self):
        return 700

    def fmt(self, v):
        d = self.e.get('decimals', 0)
        s = f'{v:,.{d}f}'.replace(',', '#').replace('.', ',').replace('#', '.')
        return f"{self.e.get('prefix', '')}{s}{self.e.get('suffix', '')}"

    def monta(self):
        e = self.e
        self.f, self.c = e.get('font', 'anton'), e.get('color', 'ouro')
        self.tam = cabe(self.fmt(e['to']).replace('1', '8'), self.f, e.get('size', 340), e.get('width', 980))
        self.caixa = [-e.get('width', 980) / 2, -self.tam * .4, e.get('width', 980) / 2, self.tam * .4]
        self.dur = min(e.get('dur', 1.4), (self.t1 - self.t0) * .7)

    def itens(self, t):
        e, u = self.e, t - self.t0
        q = vaivem(u / self.dur) if e.get('linear') is None else lim(u / self.dur)
        txt = self.fmt(e.get('from', 0) + (e['to'] - e.get('from', 0)) * q)
        face, somb, _ = glifo(txt, self.f, self.tam, self.c, e.get('style', '3d'), max(5, self.tam // 30), 0)
        fim = u - self.dur
        s = passa(u / .3) * (1 + (.12 * math.exp(-fim * 9) * math.cos(fim * 22) if fim > 0 else 0))
        sq = self.saida(t)
        M = self.grupo(t) @ pose3d(0, 0, max(.02, s) * (1 + .6 * sq * sq))
        yield 's', somb, M, 1 - sq, 20 * sq, None
        yield 'f', face, M, 1 - sq, 20 * sq, None


# ================= cartões e telas =================
def cartao(img, r, borda=0):
    """Imagem BGR -> sprite com canto redondo e moldura branca opcional."""
    h, w = img.shape[:2]
    if borda:
        f = np.full((h + 2 * borda, w + 2 * borda, 3), 255, np.uint8)
        f[borda:-borda, borda:-borda] = np.where(mascara_ret(w, h, max(2, r - borda))[..., None] > 127, img, 255)
        img, h, w = f, *f.shape[:2]
    return Sprite(np.dstack([img, mascara_ret(w, h, r)]))


LEQUES = {1: [(0, 0, -4)], 2: [(-190, 10, -9), (190, -10, 8)], 3: [(-270, 40, -13), (270, 40, 13), (0, -20, 0)],
          4: [(-330, 70, -17), (-115, 0, -6), (115, 0, 6), (330, 70, 17)], 5: [(-350, 90, -20), (350, 90, 20), (-185, 25, -10), (185, 25, 10), (0, -10, 0)]}


class Fotos(Evento):
    """Cartões inclinados com fotos ou vídeos: fan (leque), stack (pilha), grid (grade 2 colunas), solo, orbit (gira em volta da pessoa)."""

    def y0(self):
        return 760

    def monta(self):
        e = self.e
        self.jeito = e.get('layout', 'fan' if len(e['items']) > 1 else 'solo')
        if self.jeito not in ('fan', 'stack', 'grid', 'solo', 'orbit'):
            raise SystemExit(f'layout desconhecido: {self.jeito}')
        n = len(e['items'])
        if n > 5 and self.jeito == 'fan':
            raise SystemExit('Leque aceita até 5 fotos')
        w0, h0 = {'solo': (640, 800), 'grid': (440, 300), 'orbit': (300, 390)}.get(self.jeito, (420, 540))
        self.w, self.h = e.get('w', w0), e.get('h', h0)
        self.r, self.b = e.get('radius', 38), e.get('border', 0 if self.jeito == 'grid' else 12)
        self.m = [Midia(self.arq(a), self.w, self.h) for a in e['items']]
        self.rot = [None] * n
        for i, l in enumerate(e.get('labels', [])):
            if l:
                self.rot[i] = etiqueta(l, 40)
        self.fixo = [cartao(m.ult, self.r, self.b) if m.cap is None else None for m in self.m]
        self.passo = e.get('step', .1)
        self.volta = self.jeito == 'orbit'

    def onde(self, i, t):
        n, u = len(self.m), t - self.t0
        if self.jeito == 'fan':
            x, y, a = LEQUES[n][i]
            k = self.w / 420
            return x * k, y * k, dict(rz=a), 1
        if self.jeito == 'stack':
            r = random.Random(i * 7 + 3)
            return r.uniform(-40, 40), r.uniform(-30, 30), dict(rz=r.uniform(-11, 11)), 1
        if self.jeito == 'grid':
            lin = (n + 1) // 2
            return (i % 2 - .5) * (self.w + 36), (i // 2 - (lin - 1) / 2) * (self.h + 36), {}, 1
        if self.jeito == 'orbit':
            a = 2 * math.pi * i / n + u * self.e.get('speed', 1.1)
            return 430 * math.sin(a), 60 * math.cos(a), dict(ry=28 * math.sin(a), s=.8 + .3 * math.cos(a)), .55 + .45 * (math.cos(a) + 1) / 2
        return 0, 0, dict(rz=self.e.get('tilt', -5)), 1

    def foco(self, i):
        """Quando o cursor chega em cada cartão (grade)."""
        a = self.t0 + .7
        return a + i * (self.t1 - .3 - a) / len(self.m)

    def itens(self, t):
        G, sq = self.grupo(t), self.saida(t, .3)
        n = len(self.m)
        ordem = range(n)
        if self.jeito == 'orbit':
            ordem = sorted(ordem, key=lambda i: math.cos(2 * math.pi * i / n + (t - self.t0) * self.e.get('speed', 1.1)))
        cursor = self.e.get('cursor', self.jeito == 'grid')
        for i in ordem:
            if self.volta and self.passe and (math.cos(2 * math.pi * i / n + (t - self.t0) * self.e.get('speed', 1.1)) < 0) != (self.passe == 'tras'):
                continue
            u = t - self.t0 - i * self.passo
            if u <= 0:
                continue
            x, y, kw, luz = self.onde(i, t)
            r = random.Random(i + 11)
            q = mola(u * 1.15, 1.6, 5.2)
            k = 1 - q
            kw = dict(kw)
            kw['rz'] = kw.get('rz', 0) + k * r.choice((-60, 60))
            kw['ry'] = kw.get('ry', 0) + k * 50 + 5 * math.sin(u * 1.5 + i)
            kw['rx'] = kw.get('rx', 0) + 4 * math.sin(u * 1.8 + i * 2)
            if self.jeito != 'orbit':
                y += 1300 * k
            if self.jeito == 'orbit':
                kw['s'] *= max(.02, q)
            desf = 0
            if cursor:
                f = t - self.foco(i)
                aceso = lim(f / .15) * (1 - .6 * lim((f - (self.t1 - self.t0) / n) / .3))
                kw['s'] = kw.get('s', 1) * (1 + .07 * aceso)
                desf = 7 * (1 - lim(f / .15)) if self.e.get('hide', True) else 0
            if sq:
                x, y = x * (1 + sq), y + 1500 * sq * sq
                kw['rz'] += 25 * sq * (1 if i % 2 else -1)
            sp = self.fixo[i] or cartao(self.m[i].quadro(t - self.t0), self.r, self.b)
            M = G @ pose3d(x, y, **kw)
            yield ('s', i), sombra_ret(sp.w, sp.h, self.r), M @ T(0, 22), luz, 0, None
            yield ('c', i), sp, M, 1 if luz == 1 else .35 + .65 * luz, desf, None
            if self.rot[i] is not None:
                q2 = mola((u - .35) * 1.4, 2.4, 6)
                if q2 > 0:
                    yield ('r', i), self.rot[i], M @ pose3d(0, sp.h / 2 - 20, q2, rz=-kw['rz'] * .5), 1, desf, None
        if cursor:
            pts = [(self.t0 + .25, 420, 700)]
            for i in range(n):
                x, y, _, _ = self.onde(i, t)
                pts.append((self.foco(i), x + self.w * .12, y + self.h * .15))
            yield from seta_mouse(G, t, pts, 1 - sq)


class Itens(Fotos):
    """Grade só com texto (cards do modo Hyper)."""
    tras = True

    def y0(self):
        return 700

    def monta(self):
        e = self.e
        self.jeito, self.w, self.h, self.r, self.b, self.passo = 'grid', e.get('w', 450), e.get('h', 270), 44, 0, .1
        self.m, self.rot, self.fixo = e['items'], [None] * len(e['items']), []
        for txt in e['items']:
            f = np.linspace(0, 1, self.h)[:, None, None]
            a, b = np.array(cor(e.get('color', 'laranja')), float), np.array(cor(e.get('color', 'laranja')), float) * .68
            im = np.repeat((a * (1 - f) + b * f).astype(np.uint8), self.w, 1)
            s = cartao(im, self.r)
            tela = Image.fromarray(s.a[..., [2, 1, 0, 3]])
            tam = cabe(txt, 'inter_preta', 60, self.w - 60)
            ImageDraw.Draw(tela).text((self.w / 2, self.h / 2), txt, font=fonte('inter_preta', tam), fill='white', anchor='mm')
            self.fixo.append(Sprite.pil(tela))


class Tela_(Evento):
    """B-roll ou fundo ocupando a tela inteira. enter: cut, zoom, circle, slices, slide, glitch."""
    z = 0

    def monta(self):
        self.jeito = self.e.get('enter', 'zoom')
        if self.jeito not in ('cut', 'zoom', 'circle', 'slices', 'slide', 'glitch'):
            raise SystemExit(f'enter desconhecido: {self.jeito}')
        self.m = Midia(self.arq(self.e['file']), W, H, self.e.get('start', 0), self.e.get('speed', 1))

    def pinta(self, tela, t):
        e, u, E = self.e, t - self.t0, tela.E
        im = self.m.quadro(u)
        z = 1.03 + e.get('push', .045) * u
        q = sai5(u / .38)
        if self.jeito == 'zoom':
            z *= 1 + .5 * (1 - q)
        A = S(E) @ T(W / 2, H / 2) @ S(z) @ T(-W / 2, -H / 2)
        im = cv2.warpAffine(im, A[:2], (tela.w, tela.h), flags=cv2.INTER_AREA if E < 1 else cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        if self.jeito == 'zoom' and q < .97:
            im = cv2.GaussianBlur(im, (0, 0), .1 + 16 * E * (1 - q))
        if e.get('dark'):
            im = cv2.convertScaleAbs(im, alpha=1 - e['dark'])
        fim = self.saida(t, .24) if e.get('leave', 'zoom') != 'cut' else 0
        a = min(1.0, u / .12 + .3) if self.jeito == 'zoom' else 1.0
        w, h = tela.w, tela.h
        m = None
        if self.jeito == 'circle' and q < 1:
            m = np.zeros((h, w), np.uint8)
            cv2.circle(m, (w // 2, int(h * .45)), int(q * h * .75), 255, -1, cv2.LINE_AA)
        elif self.jeito == 'slices' and u < .6:
            m = np.zeros((h, w), np.uint8)
            for i in range(6):
                k = sai5((u - i * .035) / .38)
                x = i * w // 6
                y = int(h * (1 - k))
                m[(y if i % 2 else 0):(h if i % 2 else h - y), x:x + w // 6 + 1] = 255
        elif self.jeito == 'slide' and q < 1:
            d = int(h * (1 - q))
            im = np.roll(im, d, 0)
            m = np.zeros((h, w), np.uint8)
            m[d:] = 255
        elif self.jeito == 'glitch' and u < .3:
            r = np.random.default_rng(int(u * 24) + 5)
            im = im.copy()
            for _ in range(9):
                y, k = int(r.integers(0, h)), int(r.integers(h // 80, h // 14))
                im[y:y + k] = np.roll(im[y:y + k], int(r.integers(-w // 5, w // 5)), 1)
            s = int(w * .018)
            im = np.dstack([np.roll(im[..., 0], s, 1), im[..., 1], np.roll(im[..., 2], -s, 1)])
        if fim:
            a *= 1 - fim
        if m is not None:
            im = np.where(m[..., None] > 127, im, tela.a)
        tela.cheio(im, a)

    def itens(self, t):
        return ()


class Textura(Tela_):
    """Luz, poeira, grão ou riscos por cima de tudo (fundo preto some)."""
    z = 9

    def pinta(self, tela, t):
        k = self.e.get('opacity', .6) * sai3((t - self.t0) / .2) * (1 - self.saida(t))
        tela.cheio(self.m.quadro(t - self.t0), k, 'clarear')


# ================= interface =================
def etiqueta(txt, tam, fundo='branco', letra='preto', icone=None, px=None):
    f = fonte('inter_preta', tam)
    l = f.getlength(txt)
    ic = int(tam * 1.25) if icone is not None else 0
    px = px or int(tam * .9)
    w, h = int(l + 2 * px + ic * 1.25), int(tam * 2.1)
    im = ret(w, h, h // 2, fundo)
    if icone is not None:
        k = icone.copy()
        k.thumbnail((ic, ic), Image.LANCZOS)
        im.alpha_composite(k, (px, (h - k.height) // 2))
    ImageDraw.Draw(im).text((px + ic * 1.25, h / 2), txt, font=f, fill=cor(letra)[::-1], anchor='lm')
    return Sprite.pil(im)


def _cursor():
    im = Image.new('RGBA', (240, 320))
    p = [(20, 10), (20, 224), (76, 172), (118, 268), (160, 250), (118, 156), (192, 150)]
    ImageDraw.Draw(im).polygon(p, fill='white', outline=(10, 10, 12, 255), width=14)
    return Sprite.pil(im.resize((80, 107), Image.LANCZOS))


CURSOR = _cursor()


def seta_mouse(G, t, pts, alfa, clique=None):
    """Cursor que passa pelos pontos [(t, x, y)]. O bico fica no ponto."""
    if t < pts[0][0]:
        return
    x, y = pts[-1][1:]
    for a, b in zip(pts, pts[1:]):
        if t < b[0]:
            d = min(b[0] - a[0], .5)
            q = vaivem((t - b[0] + d) / d)
            x, y = a[1] + (b[1] - a[1]) * q, a[2] + (b[2] - a[2]) * q - 60 * math.sin(q * math.pi)
            break
    s = 1 - .2 * math.exp(-((t - clique) / .07) ** 2) if clique else 1
    M = G @ pose3d(x + 33, y + 50, s)
    yield 'cur', CURSOR, M, alfa * lim((t - pts[0][0]) / .12), 0, None


def anel(q, r=220, c='branco'):
    a = np.zeros((2 * r + 8, 2 * r + 8), np.uint8)
    e = max(1, int(16 * (1 - q)))
    cv2.circle(a, (r + 4, r + 4), max(1, int(r * sai3(q)) - e), 255, e, cv2.LINE_AA)
    return Sprite(np.dstack([np.full((*a.shape, 3), cor(c), np.uint8), a]))


class Botao(Evento):
    """Pílula com cursor que clica. text -> after depois do clique."""

    def y0(self):
        return 1380

    def monta(self):
        e = self.e
        tam = e.get('size', 62)
        ic = Image.open(self.arq(e['icon'])).convert('RGBA') if e.get('icon') else None
        self.a = etiqueta(e['text'], tam, e.get('color', 'laranja'), e.get('text_color', 'branco'), ic)
        self.b = etiqueta(e.get('after', e['text']), tam, e.get('after_color', 'branco'), e.get('after_text_color', 'preto'))
        self.tc = e.get('click', self.t0 + min(1.0, (self.t1 - self.t0) * .5))

    def itens(self, t):
        u, d, sq = t - self.t0, t - self.tc, self.saida(t)
        s = max(.02, mola(u * 1.5, 2.6, 6)) * (1 - .1 * math.exp(-(d / .07) ** 2)) * (1 + (.1 * math.exp(-d * 8) * math.sin(d * 26) if d > 0 else 0)) * (1 - .9 * sq ** 2)
        G = self.grupo(t)
        sp = self.b if d >= 0 and (self.e.get('after') or self.e.get('after_color')) else self.a
        M = G @ pose3d(0, 0, s)
        if 0 < d < .45:
            yield 'anel', anel(d / .45), G, .8 * (1 - d / .45), 0, None
        yield 's', sombra_ret(sp.w, sp.h, sp.h // 2, .5, 26), M @ T(0, 16), 1 - sq, 0, None
        yield 'b', sp, M, 1 - sq, 0, None
        if self.e.get('cursor', True):
            yield from seta_mouse(G, t, [(self.t0 + .15, 380, 420), (self.tc, sp.w * .22, 14)], 1 - sq, self.tc)


class Selo(Evento):
    """Selo que gira e muda de forma: estrela -> quadrado (morph)."""
    def y0(self):
        return 480

    def monta(self):
        self.x = self.e.get('x', 820)
        self.R = self.e.get('size', 330) / 2
        self.txt = self.e.get('text', '').split('\n')

    def itens(self, t):
        e, u, R = self.e, t - self.t0, self.R
        sq = self.saida(t)
        q = max(.02, mola(u * 1.2, 2.2, 5))
        meio = self.t0 + e.get('morph', (self.t1 - self.t0) * .55) if e.get('morph', True) else 1e9
        k = vaivem((t - meio) / .35)
        th = np.linspace(0, 2 * np.pi, 720, endpoint=False)
        n = e.get('points', 14)
        est = 1 - .16 * (.5 + .5 * np.sign(np.sin(n * th)) * np.abs(np.sin(n * th)) ** .7)
        quad = .93 * (np.abs(np.cos(th)) ** 7 + np.abs(np.sin(th)) ** 7) ** (-1 / 7) * .92
        rr = R * (est * (1 - k) + quad * k)
        L = int(R * 2.7)
        g = (u * 28 + 200 * (1 - sai3(u / .7))) * (1 - k)
        P = np.stack([L / 2 + rr * np.cos(th + math.radians(g)), L / 2 + rr * np.sin(th + math.radians(g))], 1)
        m = np.zeros((L, L), np.uint8)
        cv2.fillPoly(m, [np.round(P * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
        ini, fim = np.array(cor(e.get('color', 'laranja')), float), np.array(cor(e.get('color2', e.get('color', 'laranja'))), float)
        c = ini * (1 - k) + fim * k
        gr = np.linspace(1.12, .8, L)[:, None, None]
        im = Image.fromarray(np.dstack([np.broadcast_to((c * gr).clip(0, 255), (L, L, 3))[..., ::-1], m]).astype(np.uint8))
        d = ImageDraw.Draw(im)
        tam = min(cabe(max(self.txt, key=len), 'inter_preta', int(R * .55), R * 1.35), int(R * 1.3 / len(self.txt)))
        for i, l in enumerate(self.txt):
            d.text((L / 2, L / 2 + (i - (len(self.txt) - 1) / 2) * tam * 1.05), l, font=fonte('inter_preta', tam), fill=cor(e.get('text_color', 'branco'))[::-1], anchor='mm')
        sp = Sprite.pil(im)
        M = self.grupo(t) @ pose3d(0, 0, q * (1 - .95 * sq * sq), rz=-12 * (1 - k) + 5 * math.sin(u * 2.4), ry=14 * math.sin(u * 1.6))
        somb = Sprite(np.dstack([np.zeros((L, L, 3), np.uint8), (m * .4).astype(np.uint8)]), premult=True)
        yield 's', somb, M @ T(0, 18), 1 - sq, 16, None
        yield 'f', sp, M, 1, 0, None


class Notificacao(Evento):
    """Aviso de celular que desce do topo."""
    def y0(self):
        return 330

    def monta(self):
        e = self.e
        w, h = 940, 210
        im = ret(w, h, 54, 'branco', .95)
        d = ImageDraw.Draw(im)
        x = 44
        if e.get('icon'):
            ic = Image.open(self.arq(e['icon'])).convert('RGBA')
            ic.thumbnail((124, 124), Image.LANCZOS)
            im.alpha_composite(ic, (40 + (124 - ic.width) // 2, 43 + (124 - ic.height) // 2))
            x = 196
        lar = w - x - 40
        tt = cabe(e['title'], 'inter_preta', 46, lar - 120)
        d.text((x, 76), e['title'], font=fonte('inter_preta', tt), fill=(18, 18, 22), anchor='lm')
        d.text((w - 40, 70), e.get('when', 'agora'), font=fonte('inter_fina', 30), fill=(140, 140, 150), anchor='rm')
        tt = cabe(e.get('text', ''), 'inter_fina', 40, lar) if e.get('text') else 40
        d.text((x, 138), e.get('text', ''), font=fonte('inter_fina', tt), fill=(60, 60, 68), anchor='lm')
        self.sp = Sprite.pil(im)

    def itens(self, t):
        u, sq = t - self.t0, self.saida(t, .3)
        q = mola(u * 1.2, 1.8, 5.5)
        M = self.grupo(t) @ pose3d(0, -520 * (1 - q) - 520 * sq * sq, .9 + .1 * q, rx=30 * (1 - q))
        yield 's', sombra_ret(self.sp.w, self.sp.h, 54, .5, 30), M @ T(0, 18), 1, 0, None
        yield 'f', self.sp, M, 1, 0, None


class Checklist(Evento):
    """Linhas com ícone que marca no tempo de cada item: items = [{text, t, ok}]."""
    def y0(self):
        return 1000

    def monta(self):
        self.l = []
        w = self.e.get('w', 900)
        for i in self.e['items']:
            im = ret(w, 124, 40, self.e.get('color', 'branco'), .96)
            tam = cabe(i['text'], 'inter', 50, w - 190)
            ImageDraw.Draw(im).text((140, 62), i['text'], font=fonte('inter', tam), fill=cor(self.e.get('text_color', 'preto'))[::-1], anchor='lm')
            ok = i.get('ok', True)
            b = Image.new('RGBA', (252, 252))
            d = ImageDraw.Draw(b)
            d.ellipse((6, 6, 246, 246), fill=cor('verde' if ok else 'vermelho')[::-1])
            for tr in ([(72, 130), (112, 170), (184, 92)],) if ok else ([(84, 84), (168, 168)], [(168, 84), (84, 168)]):
                d.line(tr, fill='white', width=26, joint='curve')
            self.l.append((Sprite.pil(im), Sprite.pil(b.resize((84, 84), Image.LANCZOS)), i.get('t', self.t0 + .3 * (len(self.l) + 1))))

    def itens(self, t):
        G, sq, n = self.grupo(t), self.saida(t, .3), len(self.l)
        for i, (li, ok, ti) in enumerate(self.l):
            q = mola((t - ti + .12) * 1.3, 1.8, 6)
            if q <= 0:
                continue
            y = (i - (n - 1) / 2) * 148
            M = G @ pose3d(-700 * (1 - q) + 1200 * sq * sq * (1 if i % 2 else -1), y, 1, ry=40 * (1 - q))
            yield ('s', i), sombra_ret(li.w, li.h, 40, .4, 24), M @ T(0, 12), 1, 0, None
            yield ('l', i), li, M, 1, 0, None
            k = mola((t - ti - .1) * 1.6, 2.6, 6)
            if k > 0:
                yield ('k', i), ok, M @ pose3d(-li.w / 2 + 76, 0, k, rz=-90 * (1 - min(1, k))), 1, 0, None


class Grafico(Evento):
    """kind bars: values + labels. kind line: linha que se desenha com seta."""
    def y0(self):
        return 900

    def monta(self):
        self.w, self.h = self.e.get('w', 880), self.e.get('h', 620)
        self.v = [float(v) for v in self.e['values']]
        if self.e.get('kind', 'bars') not in ('bars', 'line'):
            raise SystemExit('chart.kind deve ser bars ou line')
        self.cart = Sprite.pil(ret(self.w + 100, self.h + 130, 56, self.e.get('bg', 'branco'), .97)) if self.e.get('card', True) else None

    def itens(self, t):
        e, u, w, h = self.e, t - self.t0, self.w, self.h
        sq = self.saida(t)
        q0 = mola(u * 1.2, 1.6, 6)
        G = self.grupo(t) @ pose3d(0, 900 * (1 - q0) + 900 * sq * sq, rx=35 * (1 - q0))
        if self.cart:
            yield 's', sombra_ret(self.cart.w, self.cart.h, 56), G @ T(0, 24), 1, 0, None
            yield 'c', self.cart, G, 1, 0, None
        im = Image.new('RGBA', (w * 2, (h + 60) * 2))
        d = ImageDraw.Draw(im)
        mx, n = max(self.v), len(self.v)
        dest, base = cor(e.get('color', 'laranja'))[::-1], cor(e.get('base', '#D5D8E0'))[::-1]
        letra = (30, 30, 36) if e.get('card', True) else (255, 255, 255)
        if e.get('kind', 'bars') == 'bars':
            bw = w * 2 / n
            for i, v in enumerate(self.v):
                q = max(0, mola((u - .3 - i * .09) * 1.1, 1.5, 6))
                a = (h - 90) * 2 * v / mx * q
                y1 = h * 2
                if a > 4:
                    d.rounded_rectangle((i * bw + bw * .14, y1 - a, (i + 1) * bw - bw * .14, y1), min(28, a / 2), fill=(dest if i == n - 1 or e.get('all') else base) + (255,))
                if q > .3:
                    d.text(((i + .5) * bw, y1 - a - 40), e.get('fmt', '{}').format(f'{v:g}'.replace('.', ',')), font=fonte('inter_preta', 64), fill=letra, anchor='mm')
                if i < len(e.get('labels', [])):
                    l = e['labels'][i]
                    d.text(((i + .5) * bw, y1 + 60), l, font=fonte('inter', cabe(l, 'inter', 54, bw * .95)), fill=letra, anchor='mm')
        else:
            P = np.stack([np.linspace(40, w * 2 - 80, n), h * 2 - np.array(self.v) / mx * (h * 2 - 120)], 1)
            fino = np.linspace(0, n - 1, 400)
            q = vaivem((u - .3) / e.get('dur', 1.1))
            c = np.stack([np.interp(fino, range(n), P[:, k]) for k in (0, 1)], 1)
            nr = np.ones(41) / 41
            c = np.stack([np.convolve(np.pad(c[:, k], 20, mode='edge'), nr, 'valid') for k in (0, 1)], 1)
            k = max(2, int(400 * q))
            pt = [tuple(p) for p in c[:k]]
            area = Image.new('RGBA', im.size)
            ImageDraw.Draw(area).polygon(pt + [(pt[-1][0], h * 2), (pt[0][0], h * 2)], fill=dest + (60,))
            im.alpha_composite(area)
            d.line(pt, fill=dest + (255,), width=26, joint='curve')
            d.ellipse((pt[0][0] - 13, pt[0][1] - 13, pt[0][0] + 13, pt[0][1] + 13), fill=dest)
            if k > 12:
                a = math.atan2(c[k - 1][1] - c[k - 12][1], c[k - 1][0] - c[k - 12][0])
                x, y = pt[-1]
                d.polygon([(x + 62 * math.cos(a + b), y + 62 * math.sin(a + b)) for b in (0, 2.3, -2.3)], fill=dest)
        if q0 > .2:
            yield 'g', Sprite.pil(im), G @ T(0, 10) @ S(.5), 1, 0, None


# ================= 3D e enfeites =================
class Elemento(Evento):
    """Elemento 3D da biblioteca (parado ou animado). enter: pop, cai, voa, gira3d..."""
    def y0(self):
        return 620

    def monta(self):
        e = self.e
        self.tam = e.get('size', 420)
        self.q = elemento(str(self.arq(e['file'])), self.tam)
        if e.get('tint'):
            self.q = [tinge(s, e['tint']) for s in self.q]
        self.jeito = e.get('anim', 'pop')
        self.f = e.get('float', 0 if len(self.q) > 1 else 1)
        self.e = {**e, 'float': self.f}
        self.som = None

    def itens(self, t):
        u, sq = t - self.t0, self.saida(t)
        p = entra(self.jeito, u, 0, random.Random(self.t0), self.tam)
        if p is None:
            return
        sp = self.q[int(u * FPS * self.e.get('speed', 1)) % len(self.q)]
        dx, dy, kw, al, bl = p
        if self.e.get('to'):                                        # viaja de (x, y) até to
            k = vaivem(u / max(.1, self.t1 - self.t0))
            dx, dy = dx + (self.e['to'][0] - self.x) * k, dy + (self.e['to'][1] - self.y) * k
        kw['s'] = kw.get('s', 1) * self.tam / max(sp.w, sp.h) * (1 - .95 * sq * sq)
        M = self.grupo(t) @ pose3d(dx, dy, **kw)
        if self.e.get('shadow', True):
            s = Sprite(np.dstack([np.zeros_like(sp.a[..., :3]), (sp.a[..., 3] * .38).astype(np.uint8)]), premult=True)
            yield 's', s, T(0, self.tam * .06) @ M, al, 16 * self.tam / max(sp.w, sp.h), None
        yield 'f', sp, M, al * (1 - sq ** 3), bl, None


class Chuva(Evento):
    """Vários elementos caindo ou subindo (moedas, notas, corações)."""
    sempre = True

    def monta(self):
        e = self.e
        arqs = e['file'] if isinstance(e['file'], list) else [e['file']]
        self.tam = e.get('size', 150)
        self.q = [elemento(str(self.arq(a)), self.tam * 1.4) for a in arqs]
        r = random.Random(int(self.t0 * 100))
        dur = self.t1 - self.t0
        self.p = [(r.uniform(-40, W + 40), r.uniform(0, max(.1, dur - .9)), r.uniform(.55, 1.4), r.uniform(-200, 200), r.randrange(len(arqs)), r.uniform(0, 99)) for _ in range(e.get('n', 26))]
        self.p.sort(key=lambda p: p[2])

    def itens(self, t):
        sobe = self.e.get('dir', 'cai') == 'sobe'
        for i, (x, ini, k, rot, j, f) in enumerate(self.p):
            u = t - self.t0 - ini
            if u < 0:
                continue
            y = -220 + 700 * k * u + 900 * k * u * u
            if y > H + 260:
                continue
            sp = self.q[j][int((u + f) * FPS) % len(self.q[j])]
            M = pose3d(x + 40 * math.sin(u * 3 + f), H - y if sobe else y, k * self.tam / max(sp.w, sp.h), rz=rot * u, ry=0 if len(self.q[j]) > 1 else 60 * math.sin(u * 4 + f))
            yield i, sp, M, 1 - self.saida(t), 7 * max(0, k - 1.15) * 4, None


def bola(c, d=96):
    y, x = np.mgrid[-1:1:d * 1j, -1:1:d * 1j]
    r = np.hypot(x, y)
    z = np.sqrt(np.clip(1 - r * r, 0, 1))
    l = np.clip(-.45 * x - .6 * y + .66 * z, 0, 1)
    k = .28 + .85 * l
    esp = np.clip(-.32 * x - .45 * y + .83 * z, 0, 1) ** 40
    rgb = np.clip(np.array(cor(c)) * k[..., None] + 255 * esp[..., None] * .9, 0, 255)
    return Sprite(np.dstack([rgb, np.clip((1 - r) * d / 2, 0, 1) * 255]).astype(np.uint8))


class Cone(Evento):
    """Cone de bolinhas 3D girando em volta da pessoa ou atrás dela."""
    tras = True

    def y0(self):
        return 700

    def monta(self):
        self.b = bola(self.e.get('color', 'ouro'))
        self.volta = self.e.get('around', True)
        n, self.p = self.e.get('rings', 11), []
        for i in range(n):
            f = i / (n - 1)
            R = self.e.get('r', 430) * (1 - f) + 18
            m = max(3, int(2 * math.pi * R / 86))
            for j in range(m):
                self.p.append((R, 2 * math.pi * j / m + i * .5, (f - .5) * self.e.get('h', 900), i))

    def itens(self, t):
        u, sq = t - self.t0, self.saida(t, .3)
        G = self.grupo(t)
        rosto = None
        if self.volta and self.passe != 'tras' and self.ctx.cabeca:      # nenhuma bolinha na frente do rosto
            x, y, l = self.ctx.rosto(t)
            rosto = x - G[0, 2], y - G[1, 2], l * .85
        pts = []
        for k, (R, a, y, i) in enumerate(self.p):
            q = max(0, mola((u - i * .035) * 1.2, 1.6, 5.5))
            a += u * 1.4
            R2 = R * q * (1 + 1.5 * sq * sq)
            z, x = R2 * math.cos(a), R2 * math.sin(a)
            y2 = y + z * -.28
            pts.append((z, k, x, y2, q))
        for z, k, x, y, q in sorted(pts):
            f = 1500 / (1500 - z)
            s = .5 * f * q * (1 - sq * .6)
            if rosto and z > 0:
                s *= lim((math.hypot(x * f - rosto[0], (y * f - rosto[1]) * .8) / rosto[2] - .9) / .25)
            if s > .02 and not (self.volta and self.passe and (z < 0) != (self.passe == 'tras')):
                yield k, self.b, G @ T(x * f, y * f) @ S(s), (1 - sq) * (.55 + .45 * lim((z + 430) / 860)), 0, None


class Confete(Evento):
    sempre = True

    def y0(self):
        return 900

    def monta(self):
        r = random.Random(int(self.t0 * 100))
        cs = self.e.get('colors', ['ouro', 'laranja', 'vermelho', 'azul', 'verde', 'branco'])
        self.f = [Sprite(np.dstack([np.full((26, 42, 3), cor(c), np.uint8), np.full((26, 42), 255, np.uint8)])) for c in cs]
        self.p = []
        for i in range(self.e.get('n', 130)):
            lado = i % 2
            a = math.radians(r.uniform(50, 88))
            v = r.uniform(1500, 3100)
            self.p.append((lado * W, (1 if not lado else -1) * v * math.cos(a), -v * math.sin(a), r.randrange(len(cs)), r.uniform(-500, 500), r.uniform(-700, 700), r.uniform(.6, 1.3)))

    def itens(self, t):
        u = t - self.t0
        k = (1 - math.exp(-2.2 * u)) / 2.2                               # freio do ar
        for i, (x, vx, vy, c, wr, wx, s) in enumerate(self.p):
            y = self.y + 500 + vy * k + 480 * u * u
            if y < H + 60:
                yield i, self.f[c], pose3d(x + vx * k + 25 * math.sin(u * 5 + i), y, s, wx * u, 0, wr * u), 1 - self.saida(t), 0, None


class Risco(Evento):
    """Traço de pincel que se desenha: shape = arco, sublinha, circulo, seta ou lista de pontos."""
    FORMAS = dict(sublinha=[[-300, 20], [-60, -8], [150, 0], [310, -22]], arco=[[-480, 230], [-260, -60], [120, -160], [480, -40]],
                  seta=[[-230, -190], [40, -170], [170, -20], [150, 170]])

    def y0(self):
        return 1100

    def monta(self):
        f = self.e.get('shape', 'arco')
        self.nome = f if isinstance(f, str) else 'livre'
        k = self.e.get('w', 0)
        if f == 'circulo':
            a = np.linspace(-2.2, 4.6, 200)
            P = np.stack([300 * np.cos(a) * (1 + .02 * a), 120 * np.sin(a) * (1 + .03 * a)], 1)
        else:
            if isinstance(f, str) and f not in self.FORMAS:
                raise SystemExit(f'shape desconhecido: {f}')
            c = np.array(self.FORMAS[f] if isinstance(f, str) else f, float)
            s = np.linspace(0, len(c) - 1, 200)
            P = np.stack([np.interp(s, range(len(c)), c[:, i]) for i in (0, 1)], 1)
            n = np.ones(51) / 51
            P = np.stack([np.convolve(np.r_[2 * P[0, i] - P[25:0:-1, i], P[:, i], 2 * P[-1, i] - P[-2:-27:-1, i]], n, 'valid') for i in (0, 1)], 1)
        if k:
            P *= k / np.ptp(P[:, 0])
        self.P, self.esp = P, self.e.get('size', 22)

    def itens(self, t):
        u, sq = t - self.t0, self.saida(t, .3)
        fim, ini = int(200 * vaivem(u / self.e.get('dur', .45))), int(200 * vaivem(sq))
        P = self.P[ini:fim]
        if len(P) < 4:
            return
        d = np.gradient(P, axis=0)
        nrm = np.stack([-d[:, 1], d[:, 0]], 1) / np.maximum(np.hypot(*d.T), 1e-6)[:, None]
        s = np.linspace(0, 1, len(P))
        lar = self.esp * np.clip(np.sin(np.pi * np.clip(s, .04, .96)) ** .55, .12, 1) * (1 + .12 * np.sin(s * 23)) / 2
        o = self.P.min(0) - 70
        L = np.ceil(self.P.max(0) + 70 - o).astype(int)
        m = np.zeros((L[1], L[0]), np.uint8)
        q = np.vstack([P + nrm * lar[:, None], (P - nrm * lar[:, None])[::-1]]) - o
        cv2.fillPoly(m, [np.round(q * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
        if self.nome == 'seta' and fim > 150 and not sq:
            a = math.atan2(*(P[-1] - P[-12])[::-1])
            k = 62 * lim((fim - 150) / 50)
            for b in (2.5, -2.5):
                p = P[-1] - o
                r = p + k * np.array([math.cos(a + b), math.sin(a + b)])
                cv2.line(m, tuple(np.round(p * 16).astype(int).tolist()), tuple(np.round(r * 16).astype(int).tolist()), 255, int(self.esp * .8), cv2.LINE_AA, 4)
        c = np.broadcast_to(np.array(cor(self.e.get('color', 'ouro')), np.uint8), (*m.shape, 3))
        yield 'r', Sprite(np.dstack([c, m])), self.grupo(t) @ T(*(o + L / 2)), 1, 0, None


def cantos(G, cx, cy, w, h, a, c='branco', q=1.0):
    """Moldura de seleção: tracejado e quatro quadradinhos."""
    w, h = int(max(40, w)), int(max(40, h))
    m = np.zeros((h + 40, w + 40), np.uint8)
    for x in range(20, w + 20, 40):
        for y in (20, h + 19):
            cv2.line(m, (x, y), (min(x + 22, w + 20), y), 225, 4)
    for y in range(20, h + 20, 40):
        for x in (20, w + 19):
            cv2.line(m, (x, y), (x, min(y + 22, h + 20)), 225, 4)
    for x in (20, w + 19):
        for y in (20, h + 19):
            cv2.rectangle(m, (x - 13, y - 13), (x + 13, y + 13), 255, -1)
    yield 'cantos', Sprite(np.dstack([np.full((*m.shape, 3), cor(c), np.uint8), m])), G @ T(cx, cy), a, 0, None


class Moldura(Evento):
    """Cantos de seleção em volta de alguma coisa (ou do rosto, com attach cabeca)."""
    def monta(self):
        self.w, self.h = self.e.get('w', 1.7 if self.espaco == 'cabeca' else 500), self.e.get('h', 2.0 if self.espaco == 'cabeca' else 500)
        if self.espaco == 'cabeca':
            self.x, self.y = self.e.get('x', 0), self.e.get('y', 0)

    def itens(self, t):
        q = sai5((t - self.t0) / .4)
        k = self.ctx.rosto(self.t0)[2] / self.ctx.escala_cabeca(self) if self.espaco == 'cabeca' else 1
        yield from cantos(self.grupo(t), 0, 0, self.w * k * (1.6 - .6 * q), self.h * k * (1.6 - .6 * q), q * (1 - self.saida(t)), self.e.get('color', 'branco'))


class Pixels(Evento):
    """Blocos que se desfazem."""
    def monta(self):
        self.s = Sprite(np.dstack([np.full((44, 44, 3), cor(self.e.get('color', 'branco')), np.uint8), np.full((44, 44), 255, np.uint8)]))

    def itens(self, t):
        r = random.Random(int((t - self.t0) * 15) * 31 + int(self.t0 * 100))
        for i in range(int(self.e.get('n', 22) * (1 - sai3((t - self.t0) / (self.t1 - self.t0))))):
            yield (int(t * 15), i), self.s, T(self.x + r.randrange(-10, 10) * 44, self.y + r.randrange(-4, 4) * 44), r.uniform(.45, 1), 0, None


class Arroba(Evento):
    """@ do perfil. size small: selo discreto fixo. outro: tela final com @ grande, linha e botão Seguir."""
    z = 8

    def __init__(self, e, ctx):
        e = {'attach': 'tela', **e}
        super().__init__(e, ctx)

    def y0(self):
        return 1590 if not self.e.get('outro') else 860

    def monta(self):
        e = self.e
        if not e.get('text', '').startswith('@'):
            raise SystemExit('handle.text precisa ser o @ do perfil')
        self.filhos = []
        if not e.get('outro'):
            self.sp = Sprite.pil(etiqueta_vidro(e['text'], e.get('size', 34)))
            return
        t0, t1 = self.t0, self.t1
        base = dict(t1=t1, attach='tela', out='encolhe')
        cr = lambda K, **k: self.filhos.append(K({**base, **k}, self.ctx))
        tam = cabe(e['text'], 'inter_preta', 150, 960)
        if e.get('file'):
            cr(Tela_, type='screen', t0=t0, file=e['file'], enter='circle', leave='cut', dark=e.get('dark', 0))
        cr(Texto, type='text', t0=t0 + .15, text=e['text'], font='inter_preta', size=tam, y=self.y, by='letra', anim='gira3d', step=.035, color=e.get('color', 'branco'))
        if e.get('line'):
            cr(Texto, type='text', t0=t0 + .55, text=e['line'], size=56, y=self.y - 170, anim='sobe', color=e.get('line_color', 'ouro'), step=.05)
        cr(Risco, type='swoosh', t0=t0 + .6, shape='sublinha', w=min(900, fonte('inter_preta', tam).getlength(e['text'])), y=self.y + tam * .72, color=e.get('line_color', 'ouro'), size=20)
        if e.get('button', True):
            cr(Botao, type='button', t0=t0 + .8, text=e['button'] if isinstance(e.get('button'), str) else 'Seguir', after='Seguindo', y=self.y + 330, color=e.get('button_color', 'laranja'))

    def pinta(self, tela, t):
        if self.e.get('outro') and not self.e.get('file'):
            q = sai5((t - self.t0) / .4)
            m = tela.a.copy()
            cv2.circle(m, (tela.w // 2, int(tela.h * .45)), int(q * tela.h * .8), cor(self.e.get('bg', 'preto')), -1, cv2.LINE_AA)
            tela.a[:] = m

    def itens(self, t):
        if not self.filhos:
            u = t - self.t0
            yield 'a', self.sp, self.grupo(t), self.e.get('opacity', .85) * lim(u / .3) * (1 - self.saida(t)), 0, None


def etiqueta_vidro(txt, tam):
    f = fonte('inter', tam)
    w, h = int(f.getlength(txt) + tam * 1.8), int(tam * 2)
    im = ret(w, h, h // 2, 'preto', .42)
    ImageDraw.Draw(im).text((w / 2, h / 2), txt, font=f, fill='white', anchor='mm')
    return im


class Blocos(Evento):
    """Rosto partido em faixas que deslizam e voltam. box = [x, y, w, h]; sem box, usa o rosto detectado."""
    def pinta_fundo(self, q, t):
        p = (t - self.t0) / (self.t1 - self.t0)
        amp = math.sin(math.pi * p) ** .6
        b = self.e.get('box')
        if not b:
            c = self.ctx.rosto(t)
            if c is None:
                raise SystemExit('face_blocks: não achei rosto no vídeo, informe box')
            b = [c[0] - c[2] * .75, c[1] - c[2] * .8, c[2] * 1.5, c[2] * 1.6]
        x, y, w, h = (int(v) for v in b)
        orig, n = q.copy(), 4
        for i, (dx, dy) in enumerate([(-110, -46), (96, -14), (-74, 26), (86, 60)]):
            a, k = max(0, y + i * h // n), h // n
            x0 = max(0, x)
            p = orig[a:a + k, x0:x0 + w]
            nx, ny = int(np.clip(x0 + dx * amp, 0, W - p.shape[1])), int(np.clip(a + dy * amp, 0, H - p.shape[0]))
            s = q[ny + 16:ny + 16 + p.shape[0], nx + 12:nx + 12 + p.shape[1]]
            s[:] = (s * (1 - .55 * amp)).astype(np.uint8)
            q[ny:ny + p.shape[0], nx:nx + p.shape[1]] = p
            if amp > .05:
                cv2.rectangle(q, (nx, ny), (nx + p.shape[1], ny + p.shape[0]), (255, 255, 255), 3)

    def itens(self, t):
        return ()


TIPOS = dict(text=Texto, words=Palavras, big=Gigante, arc=Arco, curve=Curva, counter=Contador, photos=Fotos, cards=Itens, screen=Tela_, texture=Textura,
             button=Botao, badge=Selo, notification=Notificacao, checklist=Checklist, chart=Grafico, asset=Elemento, rain=Chuva, cone=Cone, confetti=Confete,
             swoosh=Risco, frame=Moldura, pixels=Pixels, handle=Arroba, face_blocks=Blocos)


def cria(e, ctx):
    if e.get('type') not in TIPOS:
        raise SystemExit(f"Tipo de evento desconhecido: {e.get('type')}. Existem: {', '.join(TIPOS)}")
    try:
        ev = TIPOS[e['type']](e, ctx)
    except KeyError as x:
        raise SystemExit(f"Evento {e['type']} em {e.get('t0')}s: falta o campo {x}")
    return [ev] + getattr(ev, 'filhos', [])
