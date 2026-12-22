"""Base gráfica: sprites com transparência, perspectiva 3D, desfoque de movimento e leitura de mídias."""
import functools, math, subprocess
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, FPS = 1080, 1920, 30
FONTES = Path(__file__).resolve().parent.parent / 'fontes'
FOCO = 1500.0
CORES = {'ouro': '#FFB800', 'branco': '#FFFFFF', 'laranja': '#F57814', 'preto': '#0A0806', 'vermelho': '#E01022', 'limao': '#DEF03E',
         'azul': '#1F6BFF', 'verde': '#16C25B', 'roxo': '#7B3FF2', 'rosa': '#FF3D8B', 'cinza': '#8A8A92', 'creme': '#F6F1E6'}
DEGRADE = {'ouro': ('#FFE45C', '#F08A00'), 'laranja': ('#FFA63D', '#E8480A'), 'vermelho': ('#FF4A4A', '#A80014'), 'limao': ('#F2FF7A', '#B9D400'),
           'azul': ('#5FA8FF', '#0D3FD0'), 'verde': ('#5CF090', '#0A8F3E'), 'roxo': ('#B78BFF', '#5418C9'), 'rosa': ('#FF8FC0', '#D4105F'),
           'branco': ('#FFFFFF', '#D9D9E2')}


def cor(c):
    """Nome da paleta ou #RRGGBB -> (B, G, R)."""
    c = CORES.get(c, c)
    if not (isinstance(c, str) and len(c) == 7 and c[0] == '#'):
        raise SystemExit(f'Cor desconhecida: {c}. Use {", ".join(CORES)} ou #RRGGBB.')
    return int(c[5:7], 16), int(c[3:5], 16), int(c[1:3], 16)


# ---------- curvas de tempo ----------
def lim(t):
    return 0.0 if t < 0 else 1.0 if t > 1 else t


def sai3(t):
    return 1 - (1 - lim(t)) ** 3


def sai5(t):
    return 1 - (1 - lim(t)) ** 5


def vaivem(t):
    t = lim(t)
    return t * t * t * (t * (6 * t - 15) + 10)


def passa(t, k=1.7):
    """Passa um pouco do ponto e volta (pop)."""
    t = lim(t)
    return 1 + (k + 1) * (t - 1) ** 3 + k * (t - 1) ** 2


def mola(t, freq=3.2, amort=5.5):
    """Balanço de mola: 0 -> 1 com oscilação que morre."""
    return 1 - math.exp(-amort * t) * math.cos(freq * math.pi * t) if t > 0 else 0.0


def quica(t):
    t = lim(t) * 2.75
    for ate, meio, base in ((1, 0, 0), (2, 1.5, .75), (2.5, 2.25, .9375), (9, 2.625, .984375)):
        if t < ate:
            return (t - meio) ** 2 + base


# ---------- matrizes ----------
def T(x, y):
    return np.array([[1, 0, x], [0, 1, y], [0, 0, 1]], np.float64)


def S(sx, sy=None):
    return np.diag([sx, sx if sy is None else sy, 1.0])


def pose3d(x=0.0, y=0.0, s=1.0, rx=0.0, ry=0.0, rz=0.0, sx=1.0, sy=1.0, z=0.0):
    """Homografia de um plano centrado na origem: gira em 3D (graus), escala e põe em (x, y). z > 0 aproxima da câmera."""
    a, b, c = math.radians(rx), math.radians(ry), math.radians(rz)
    ca, sa, cb, sb, cc, sc = math.cos(a), math.sin(a), math.cos(b), math.sin(b), math.cos(c), math.sin(c)
    # R = Rz * Ry * Rx, só as duas primeiras colunas interessam (o plano tem z = 0)
    r = np.array([[cc * cb, cc * sb * sa - sc * ca], [sc * cb, sc * sb * sa + cc * ca], [-sb, cb * sa]]) * [s * sx, s * sy]
    f = FOCO
    m = np.array([[r[0, 0], r[0, 1], 0], [r[1, 0], r[1, 1], 0], [r[2, 0] / f, r[2, 1] / f, 1 - z / f]])
    return T(x, y) @ m


# ---------- sprites ----------
class Sprite:
    """Imagem BGRA pré-multiplicada, com versões menores e desfocadas guardadas."""

    def __init__(self, a, premult=False):
        if not premult:
            al = a[..., 3:4].astype(np.uint16)
            a = np.dstack([(a[..., :3] * al // 255).astype(np.uint8), a[..., 3]])
        self.a, self.h, self.w, self.c = a, a.shape[0], a.shape[1], {}

    @classmethod
    def pil(cls, im):
        a = np.asarray(im.convert('RGBA'))
        return cls(a[..., [2, 1, 0, 3]])

    def nivel(self, esc, desf):
        m = .5 ** max(0, min(4, int(math.floor(-math.log2(max(esc, 1e-3)) + .15))))
        b = round(desf * m / 1.5) * 1.5
        if (m, b) not in self.c:
            p = int(math.ceil(b * 2.6 / m)) + 2
            a = cv2.copyMakeBorder(self.a, p, p, p, p, cv2.BORDER_CONSTANT, value=(0, 0, 0, 0))
            if m < 1:
                a = cv2.resize(a, (max(1, round(a.shape[1] * m)), max(1, round(a.shape[0] * m))), interpolation=cv2.INTER_AREA)
            if b:
                a = cv2.GaussianBlur(a, (0, 0), b)
            fx, fy = (self.w + 2 * p) / a.shape[1], (self.h + 2 * p) / a.shape[0]
            self.c[m, b] = a, T(-p - self.w / 2, -p - self.h / 2) @ S(fx, fy)
            if len(self.c) > 24:
                self.c.pop(next(iter(self.c)))
        return self.c[m, b]


def proj(M, pts):
    q = np.c_[pts, np.ones(len(pts))] @ M.T
    return q[:, :2] / np.maximum(q[:, 2:], 1e-3)


class Tela:
    def __init__(self, a, E):
        self.a, self.E = a, E                      # E: escala de saída (0,5 no preview)
        self.h, self.w = a.shape[:2]

    def cola(self, sp, M, alpha=1.0, desf=0.0, Mant=None, modo=None):
        """Cola o sprite com a homografia M (origem no centro dele). Mant: matriz de um instante antes, para o rastro de movimento."""
        if alpha <= .004:
            return
        cant = np.array([[-sp.w, -sp.h], [sp.w, -sp.h], [sp.w, sp.h], [-sp.w, sp.h]]) / 2
        P = proj(M, cant)
        area = .5 * abs(np.dot(P[:, 0], np.roll(P[:, 1], 1)) - np.dot(P[:, 1], np.roll(P[:, 0], 1)))
        esc = math.sqrt(max(area, 1e-6) / (sp.w * sp.h))
        n = 1
        if Mant is not None:
            Q = proj(Mant, cant)
            d = np.abs(P - Q).max()
            n = int(np.clip(d / (11 * self.E), 1, 10))
        a, A = sp.nivel(esc * 1.0, desf)
        ha, wa = a.shape[:2]
        Ms = [M] if n == 1 else [M * (1 - k / n) / M[2, 2] + Mant * (k / n) / Mant[2, 2] for k in range(n)]
        c2 = np.array([[0, 0], [wa, 0], [wa, ha], [0, ha]], float)
        todos = np.vstack([proj(m @ A, c2) for m in Ms])
        x0, y0 = np.floor(todos.min(0)).astype(int) - 1
        x1, y1 = np.ceil(todos.max(0)).astype(int) + 1
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, self.w), min(y1, self.h)
        if x1 <= x0 or y1 <= y0:
            return
        ac = None
        for m in Ms:
            r = cv2.warpPerspective(a, T(-x0, -y0) @ m @ A, (int(x1 - x0), int(y1 - y0)), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
            if n == 1:
                ac = r
            else:
                ac = r.astype(np.float32) if ac is None else cv2.accumulate(r, ac)
        if n > 1 or alpha < .996:
            ac = cv2.convertScaleAbs(ac, alpha=alpha / n)
        self.mistura(ac, x0, y0, modo)

    def mistura(self, s, x0, y0, modo=None):
        d = self.a[y0:y0 + s.shape[0], x0:x0 + s.shape[1]]
        al = s[..., 3]
        inv = cv2.merge([255 - al] * 3)
        if modo == 'soma':
            cv2.add(d, s[..., :3], dst=d)
        else:
            cv2.add(cv2.multiply(d, inv, scale=1 / 255), s[..., :3], dst=d)

    def cheio(self, img, alpha=1.0, modo=None):
        """Imagem BGR cobrindo a tela inteira."""
        if img.shape[:2] != (self.h, self.w):
            img = cv2.resize(img, (self.w, self.h), interpolation=cv2.INTER_AREA)
        if modo == 'clarear':                       # "tela": preto some, luz soma
            i = cv2.convertScaleAbs(img, alpha=alpha)
            self.a[:] = 255 - cv2.multiply(255 - self.a, 255 - i, scale=1 / 255)
        elif alpha >= .996:
            self.a[:] = img
        else:
            cv2.addWeighted(img, alpha, self.a, 1 - alpha, 0, dst=self.a)


# ---------- texto ----------
@functools.lru_cache(256)
def fonte(nome, tam):
    if nome == 'anton':
        return ImageFont.truetype(str(FONTES / 'Anton-Regular.ttf'), tam)
    if nome == 'cursiva':
        f = ImageFont.truetype(str(FONTES / 'DancingScript.ttf'), tam)
        f.set_variation_by_name(b'Bold')
        return f
    if nome not in ('inter', 'inter_fina', 'inter_preta'):
        raise SystemExit(f'Fonte desconhecida: {nome}. Use anton, inter, inter_fina, inter_preta ou cursiva.')
    f = ImageFont.truetype(str(FONTES / 'Inter.ttf'), tam)
    f.set_variation_by_name({'inter': b'Bold', 'inter_fina': b'Medium', 'inter_preta': b'Black'}[nome])
    return f


def cabe(texto, nome, tam, larg):
    c = fonte(nome, tam).getlength(texto)
    return tam if c <= larg else max(16, int(tam * larg / c))


@functools.lru_cache(4096)
def glifo(txt, nome, tam, c, estilo='liso', fundo3d=0, contorno=0):
    """(face, sombra, brilho) de um trecho. A origem do sprite é o meio da largura de avanço e o meio da altura das maiúsculas."""
    f = fonte(nome, tam)
    cap = f.getbbox('H')
    av = f.getlength(txt)
    ci = (cap[1] + cap[3]) / 2
    p = int(tam * .34) + fundo3d + contorno + 8
    larg, alt = int(av + 2 * p), int((cap[3] - cap[1]) + 2 * p + tam * .5)
    ox, oy = larg / 2 - av / 2, alt / 2 - ci
    m = Image.new('L', (larg, alt))
    ImageDraw.Draw(m).text((ox, oy), txt, font=f, fill=255)
    m = np.asarray(m)
    rgb = np.empty((alt, larg, 3), np.float32)
    cb = np.array(cor(c), np.float32)
    if estilo in ('degrade', '3d') and c in DEGRADE:
        a, b = (np.array(cor(x), np.float32) for x in DEGRADE[c])
        r = np.clip((np.arange(alt) - (alt / 2 - (cap[3] - cap[1]) / 2)) / (cap[3] - cap[1]), 0, 1)[:, None, None]
        rgb[:] = a * (1 - r) + b * r
    else:
        rgb[:] = cb
    mf = m.astype(np.float32) / 255
    if estilo in ('degrade', '3d') and tam > 90:    # filete de luz em cima à esquerda, sombra embaixo à direita
        k = max(2, tam / 130)
        borr = cv2.GaussianBlur(mf, (0, 0), k)
        luz = borr - cv2.warpAffine(borr, np.float32([[1, 0, k * 1.6], [0, 1, k * 1.6]]), (larg, alt))
        rgb += (luz * mf * 260)[..., None]
    face = np.dstack([np.clip(rgb, 0, 255), m]).astype(np.uint8)
    pm = face.copy()
    pm[..., :3] = (face[..., :3].astype(np.uint16) * face[..., 3:4] // 255).astype(np.uint8)
    if estilo == 'vazado':
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (max(3, tam // 28 | 1),) * 2)
        b = cv2.subtract(cv2.dilate(m, k), cv2.erode(m, k))
        pm = np.dstack([(b[..., None] * cb / 255).astype(np.uint8), b])
    base = np.zeros_like(pm)

    def poe(cima, baixo):
        inv = 255 - cima[..., 3:4].astype(np.uint16)
        return (cima + baixo * inv // 255).astype(np.uint8)
    if contorno:
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * contorno + 1,) * 2)
        b = cv2.dilate(m, k)
        base = np.dstack([np.zeros((alt, larg, 3), np.uint8), b]) if sum(cor(c)) > 200 else np.dstack([b] * 4)
    if fundo3d:
        esc = cb * .34
        ext = np.zeros_like(m)
        for i in range(fundo3d, 0, -1):
            ext = np.maximum(ext, cv2.warpAffine(m, np.float32([[1, 0, i * .75], [0, 1, i]]), (larg, alt)))
        g = np.linspace(1.15, .65, alt)[:, None, None]
        base = poe(base, np.dstack([(ext[..., None] / 255 * esc * g).clip(0, 255).astype(np.uint8), ext]))
    s = cv2.GaussianBlur(cv2.warpAffine(np.maximum(m, base[..., 3]), np.float32([[1, 0, 0], [0, 1, tam * .05 + fundo3d]]), (larg, alt)), (0, 0), max(3, tam * .07))
    sombra = np.dstack([np.zeros((alt, larg, 3), np.uint8), (s * .55).astype(np.uint8)])
    neon = None
    if estilo == 'neon':
        g = np.clip(cv2.GaussianBlur(mf, (0, 0), tam * .05) * .9 + cv2.GaussianBlur(mf, (0, 0), tam * .14) * .9, 0, 1)
        neon = Sprite(np.dstack([(g[..., None] * cb).astype(np.uint8), (g * 120).astype(np.uint8)]), premult=True)
        pm = np.dstack([(m[..., None] / 255 * (cb * .25 + 191)).astype(np.uint8), m])
    return Sprite(poe(pm, base), premult=True), Sprite(sombra, premult=True), neon


def altura_caixa(nome, tam):
    b = fonte(nome, tam).getbbox('H')
    return b[3] - b[1]


# ---------- formas ----------
def ret(w, h, r, c, alpha=1.0, borda=None, eb=3):
    """Retângulo arredondado liso (suavizado 3x)."""
    k = 3
    im = Image.new('RGBA', (w * k, h * k))
    b, g, v = cor(c)
    ImageDraw.Draw(im).rounded_rectangle((0, 0, w * k - 1, h * k - 1), min(r, h // 2, w // 2) * k, fill=(v, g, b, int(255 * alpha)),
                                         outline=None if borda is None else cor(borda)[::-1] + (255,), width=eb * k)
    return im.resize((w, h), Image.LANCZOS)


@functools.lru_cache(64)
def mascara_ret(w, h, r):
    m = Image.new('L', (w * 3, h * 3))
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w * 3 - 1, h * 3 - 1), r * 3, fill=255)
    return np.asarray(m.resize((w, h), Image.LANCZOS))


@functools.lru_cache(64)
def sombra_ret(w, h, r, forca=.45, d=34):
    p = d * 3
    m = cv2.copyMakeBorder(mascara_ret(w, h, r), p, p, p, p, cv2.BORDER_CONSTANT)
    m = cv2.GaussianBlur(m, (0, 0), d)
    return Sprite(np.dstack([np.zeros((*m.shape, 3), np.uint8), (m * forca).astype(np.uint8)]), premult=True)


# ---------- mídias ----------
def cobre(im, w, h):
    """Redimensiona e corta no centro para preencher w x h."""
    k = max(w / im.shape[1], h / im.shape[0])
    im = cv2.resize(im, (max(w, round(im.shape[1] * k)), max(h, round(im.shape[0] * k))), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC)
    y, x = (im.shape[0] - h) // 2, (im.shape[1] - w) // 2
    return im[y:y + h, x:x + w]


class Midia:
    """Foto ou vídeo sem transparência; quadro(t) já cortado em w x h."""

    def __init__(self, arq, w, h, ini=0.0, vel=1.0):
        self.w, self.h, self.ini, self.vel = w, h, ini, vel
        self.cap, self.ult, self.pos = None, None, -1
        if Path(arq).suffix.lower() in ('.mp4', '.mov', '.webm', '.mkv', '.m4v'):
            self.cap = cv2.VideoCapture(str(arq))
            self.fps = self.cap.get(cv2.CAP_PROP_FPS) or 30
            self.n = int(self.cap.get(cv2.CAP_PROP_FRAME_COUNT))
            if self.n < 1:
                raise SystemExit(f'Não consegui abrir o vídeo {arq}')
        else:
            im = Image.open(arq)
            from PIL import ImageOps
            im = ImageOps.exif_transpose(im).convert('RGBA')
            f = Image.new('RGBA', im.size, (255, 255, 255, 255))
            f.alpha_composite(im)
            self.ult = cobre(np.asarray(f)[..., [2, 1, 0]], w, h)

    def quadro(self, t):
        if self.cap is None:
            return self.ult
        i = int(max(0, self.ini + t * self.vel) * self.fps) % self.n
        if i == self.pos:
            return self.ult
        if i < self.pos or i > self.pos + 20:
            self.cap.set(cv2.CAP_PROP_POS_FRAMES, i)
            self.pos = i - 1
        while self.pos < i:
            ok = self.cap.grab()
            self.pos += 1
            if not ok:
                break
        ok, q = self.cap.retrieve()
        if ok:
            self.ult = cobre(q, self.w, self.h)
        elif self.ult is None:
            self.ult = np.zeros((self.h, self.w, 3), np.uint8)
        return self.ult


@functools.lru_cache(32)
def elemento(arq, tam):
    """Elemento com transparência (webp/png parado ou webm em loop) -> lista de sprites."""
    p = Path(arq)
    if p.suffix == '.webm':
        L = min(600, int(tam * 1.15))
        b = subprocess.run(['ffmpeg', '-v', 'error', '-c:v', 'libvpx-vp9', '-i', str(p), '-vf', f'scale={L}:{L}', '-f', 'rawvideo', '-pix_fmt', 'bgra', '-'],
                           capture_output=True, check=True).stdout
        return [Sprite(q) for q in np.frombuffer(b, np.uint8).reshape(-1, L, L, 4)]
    return [Sprite.pil(Image.open(p))]


def tinge(sp, c):
    """Pinta um ícone branco com outra cor."""
    return Sprite(np.dstack([(sp.a[..., 3:4] / 255 * np.array(cor(c))).astype(np.uint8), sp.a[..., 3]]), premult=True)
