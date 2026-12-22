"""Gera fundos animados em loop perfeito (6 s, 30 fps, 1080x1920) e texturas para sobrepor (fundo preto, modo "tela").
Uso: python gerar_fundos.py [nome ...]"""
import subprocess, sys
from pathlib import Path

import cv2
import numpy as np

W, H, FPS, N = 1080, 1920, 30, 180
w, h = W // 2, H // 2          # calcula na metade e amplia
SAIDA = Path(__file__).resolve().parent.parent / 'fundos'
Y, X = np.mgrid[0:h, 0:w].astype(np.float32)
U, V = X / w - .5, (Y / h - .5) * H / W
TAU = 2 * np.pi


def cor(hexa):
    return np.array([int(hexa[i:i + 2], 16) for i in (5, 3, 1)], np.float32)


def manchas(t, base, cores, r=.42, seed=1):
    """Degradê líquido: manchas de cor passeando em órbitas fechadas."""
    g = np.random.default_rng(seed)
    im = np.ones((h, w, 3), np.float32) * cor(base)
    for c in cores:
        cx, cy, ax, ay, p, q = g.uniform(-.4, .4), g.uniform(-.75, .75), g.uniform(.1, .3), g.uniform(.15, .4), g.uniform(0, TAU), g.uniform(0, TAU)
        x, y = cx + ax * np.sin(TAU * t + p), cy + ay * np.cos(TAU * t + q)
        a = np.exp(-((U - x) ** 2 + (V - y) ** 2) / (r * r * .9))[..., None]
        im = im * (1 - a) + cor(c) * a
    return im


def pontos(t, base, luz, n=150, seed=2, r=(1, 4), sobe=1):
    g = np.random.default_rng(seed)
    im = np.zeros((h, w), np.float32)
    x0, y0, vel, rr, br, p = g.uniform(0, w, n), g.uniform(0, 1, n), g.integers(1, 3, n), g.uniform(*r, n), g.uniform(.25, 1, n), g.uniform(0, TAU, n)
    for i in range(n):
        y = ((y0[i] - sobe * vel[i] * t) % 1) * (h + 80) - 40
        x = x0[i] + 14 * np.sin(TAU * t + p[i])
        k = br[i] * (.65 + .35 * np.sin(TAU * 2 * t + p[i]))
        lay = np.zeros_like(im) if r[1] > 10 else im
        cv2.circle(lay, (int(x * 8), int(y * 8)), int(rr[i] * 8), float(k), -1, cv2.LINE_AA, 3)
        if r[1] > 10:
            im = np.maximum(im, lay)
    im = im + cv2.GaussianBlur(im, (0, 0), 7) * .8
    return np.ones((h, w, 3), np.float32) * cor(base) + im[..., None] * cor(luz)


def grade(t, base, linha):
    """Chão em perspectiva andando para a câmera, com horizonte aceso."""
    z = .28 / np.maximum(np.abs(V) - .03, 1e-3)
    gx, gz = np.abs(((U * z * 5) % 1) - .5), np.abs(((z * 1.6 + t * 6) % 1) - .5)
    esp = .02 * np.maximum(z, 1)
    m = np.maximum(np.clip(1 - (.5 - gx) / esp, 0, 1), np.clip(1 - (.5 - gz) / esp, 0, 1)) * np.clip(1.6 - z * .16, 0, 1)
    luz = np.exp(-np.abs(V) * 9) * .8
    m = m + cv2.GaussianBlur(m, (0, 0), 5) * .8 + luz
    return cor(base) + m[..., None] * cor(linha)


def raios(t, a, b, n=14):
    ang = np.arctan2(V, U) + TAU * t / n
    s = np.sin(ang * n)
    m = np.clip(s * 14 * np.hypot(U, V) + .5, 0, 1)[..., None]
    return (cor(a) * m + cor(b) * (1 - m)) * (1.08 - .45 * np.hypot(U, V))[..., None]


def ondas(t, base, cores):
    im = np.ones((h, w, 3), np.float32) * cor(base)
    for i, c in enumerate(cores):
        y = -.55 + i * 1.3 / len(cores) + .1 * np.sin(U * 5 + i * 1.3 + TAU * t) + .05 * np.sin(U * 9 - i + TAU * 2 * t)
        sombra = np.clip(1 - (y - V) / .07, 0, 1) * (V < y)
        im *= (1 - .35 * sombra)[..., None]
        m = np.clip((V - y) * w * .8, 0, 1)[..., None]
        im = im * (1 - m) + cor(c) * m
    return im


def malha(t, base, c):
    """Bolinhas em meio-tom que respiram em onda."""
    p = 30
    fx, fy = (X % p) - p / 2, (Y % p) - p / 2
    cx, cy = X - fx, Y - fy
    r = 4.5 + 4 * np.sin(TAU * t + cx * .012 + cy * .009) + 3 * np.sin(TAU * t - cy * .014)
    m = np.clip(r - np.hypot(fx, fy) + .5, 0, 1)[..., None]
    return cor(base) * (1 - m) + cor(c) * m


def aneis(t, base, c):
    d = np.hypot(U, V)
    m = np.clip(np.sin((d * 9 - t * 3) * TAU) * 3 - 1.6, 0, 1) * np.clip(1.3 - d * 1.1, 0, 1)
    return cor(base) + (m + cv2.GaussianBlur(m, (0, 0), 6) * .7)[..., None] * cor(c)


def vazamento(t, cores, seed):
    im = manchas(t, '#000000', cores, .33, seed)
    borda = np.clip(np.abs(U) * 2.6 - .25 + .25 * np.sin(TAU * t + V * 3), 0, 1)
    return im * borda[..., None]


def riscos(t, seed=5, n=70):
    """Linhas de velocidade saindo do centro."""
    g = np.random.default_rng(seed)
    im = np.zeros((h, w), np.float32)
    for _ in range(n):
        a, p, k, l = g.uniform(0, TAU), g.uniform(0, 1), g.integers(3, 6), g.uniform(.08, .3)
        d = (p + k * t) % 1
        r0, r1 = .25 + d * 1.1, .25 + (d + l) * 1.1
        q = [(int((.5 + r * np.cos(a)) * w * 8), int((h / 2 + r * np.sin(a) * w) * 8)) for r in (r0, r1)]
        cv2.line(im, q[0], q[1], float(g.uniform(.3, 1)), int(g.integers(1, 4)), cv2.LINE_AA, 3)
    return im[..., None] * cor('#ffffff')


def poeira(t):
    return pontos(t, '#000000', '#fff2d8', 90, 9, (.6, 2.2), 1)


def grao(t):
    g = np.random.default_rng(int(round(t * N)) // 2)
    im = g.normal(26, 24, (h, w)).astype(np.float32)
    for _ in range(3):
        x = int(g.integers(0, w))
        im[:, x:x + 1] += g.uniform(20, 80)
    return np.repeat(im[..., None], 3, 2)


F = {
    'degrade_ouro': lambda t: manchas(t, '#140c02', ['#ffb000', '#ff6a00', '#5a2a00', '#ffd45e'], .4, 3),
    'degrade_azul': lambda t: manchas(t, '#030a24', ['#1f6bff', '#00c2ff', '#0a1c6b', '#5b8cff'], .42, 4),
    'degrade_roxo': lambda t: manchas(t, '#0c0420', ['#7b3ff2', '#ff3d8b', '#2a0f6b', '#b07bff'], .42, 5),
    'degrade_vermelho': lambda t: manchas(t, '#160204', ['#f01e2c', '#ff5a1f', '#5c0610', '#b3001b'], .42, 6),
    'degrade_verde': lambda t: manchas(t, '#02140b', ['#16c25b', '#c6ff2e', '#06512a', '#00a37a'], .42, 7),
    'degrade_claro': lambda t: manchas(t, '#f7f5f0', ['#ffe2b8', '#ffd0c2', '#dfe8ff', '#ffffff'], .5, 8),
    'particulas_ouro': lambda t: pontos(t, '#0b0804', '#ffc04a'),
    'particulas_brancas': lambda t: pontos(t, '#0a0a0d', '#ffffff', 120, 11),
    'bokeh_ouro': lambda t: pontos(t, '#120a03', '#ff9d2e', 34, 12, (18, 55), 1) * .5,
    'grade_laranja': lambda t: grade(t, '#0a0503', '#ff6a1a'),
    'grade_azul': lambda t: grade(t, '#02040f', '#2f7bff'),
    'raios_laranja': lambda t: raios(t, '#ff6a1a', '#ff4a00'),
    'raios_amarelos': lambda t: raios(t, '#ffd21f', '#ffb800'),
    'raios_pretos': lambda t: raios(t, '#1c1c20', '#101013'),
    'ondas_laranja': lambda t: ondas(t, '#fff3e6', ['#ffd9a8', '#ffb35c', '#ff8a2b', '#ff5a1f', '#d93a0a']),
    'ondas_azuis': lambda t: ondas(t, '#eaf2ff', ['#bcd6ff', '#7fb0ff', '#3f82ff', '#1f5de0', '#0f3aa0']),
    'meio_tom_preto': lambda t: malha(t, '#ffb81c', '#15151a'),
    'meio_tom_claro': lambda t: malha(t, '#f6f4ef', '#e2ddd2'),
    'meio_tom_vermelho': lambda t: malha(t, '#f01e2c', '#b3101c'),
    'aneis_ouro': lambda t: aneis(t, '#0b0804', '#ffb01c'),
    'aneis_azuis': lambda t: aneis(t, '#03061a', '#2f7bff'),
    'sobrepor_vazamento_quente': lambda t: vazamento(t, ['#ff6a00', '#ffb000', '#ff2b2b', '#ff7a3d'], 21),
    'sobrepor_vazamento_frio': lambda t: vazamento(t, ['#1f6bff', '#b03bff', '#00c2ff', '#ff3d8b'], 22),
    'sobrepor_poeira': poeira, 'sobrepor_riscos': riscos, 'sobrepor_grao': grao,
}


def gera(n):
    SAIDA.mkdir(exist_ok=True)
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{w}x{h}', '-r', str(FPS), '-i', '-',
                          '-vf', f'scale={W}:{H}:flags=bicubic', '-c:v', 'libx264', '-crf', '38' if n == 'sobrepor_grao' else '24', '-preset', 'medium', '-pix_fmt', 'yuv420p', SAIDA / f'{n}.mp4'], stdin=subprocess.PIPE)
    dither = np.random.default_rng(0).uniform(-.9, .9, (h, w, 1)).astype(np.float32)
    for i in range(N):
        p.stdin.write(np.clip(F[n](i / N) + dither, 0, 255).astype(np.uint8).tobytes())
    p.stdin.close()
    return p.wait()


if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    cv2.setNumThreads(1)
    nomes = sys.argv[1:] or list(F)
    with ProcessPoolExecutor(3) as ex:
        for n, r in zip(nomes, ex.map(gera, nomes)):
            print(n, 'ok' if r == 0 else f'ERRO {r}')
