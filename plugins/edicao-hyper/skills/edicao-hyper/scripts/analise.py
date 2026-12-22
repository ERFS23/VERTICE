"""Preparação do vídeo, feita uma vez e guardada em cache: vídeo base (30 fps, 1080x1920), recorte da pessoa e posição da cabeça."""
import hashlib, json, subprocess, sys, urllib.request
from pathlib import Path

import cv2
import numpy as np

W, H, FPS = 1080, 1920, 30
MODELOS = Path.home() / '.cache' / 'edicao-hyper'
URLS = {
    'rvm.onnx': 'https://github.com/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_mobilenetv3_fp32.onnx',
    'yunet.onnx': 'https://huggingface.co/opencv/face_detection_yunet/resolve/main/face_detection_yunet_2023mar.onnx',
}


def modelo(nome):
    p = MODELOS / nome
    if not p.is_file():
        MODELOS.mkdir(parents=True, exist_ok=True)
        print('baixando', nome)
        tmp = p.with_suffix('.parcial')
        urllib.request.urlretrieve(URLS[nome], tmp)
        tmp.rename(p)
    return str(p)


def sonda(video, campos, stream='v:0'):
    r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', stream, '-show_entries', campos, '-of', 'json', str(video)],
                       capture_output=True, text=True, check=True)
    return json.loads(r.stdout)


def cria_base(video, base):
    s = sonda(video, 'stream=color_transfer,color_space')['streams'][0]
    vf = []
    if s.get('color_transfer') in ('arib-std-b67', 'smpte2084'):      # HDR de celular: sem isso a imagem fica lavada
        vf.append('zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv')
    elif s.get('color_space') in ('bt470bg', 'smpte170m'):
        vf.append('scale=in_color_matrix=bt601:out_color_matrix=bt709')
    vf.append(f'fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos,crop={W}:{H},setsar=1,format=yuv420p')
    tmp = base.with_suffix('.tmp.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(video), '-an', '-vf', ','.join(vf), '-c:v', 'libx264', '-g', '1', '-crf', '14',
                    '-preset', 'veryfast', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', str(tmp)], check=True)
    tmp.rename(base)


def le_quadros(video, ini=0, n=None, larg=W, alt=H, cinza=False):
    """Entrega quadros (BGR ou cinza) a partir do índice ini. O vídeo base é todo de quadros-chave, então o salto é exato."""
    canais = 1 if cinza else 3
    cmd = ['ffmpeg', '-v', 'error', '-threads', '2', '-ss', f'{max(0, ini - .25) / FPS:.5f}', '-i', str(video)]
    if n is not None:
        cmd += ['-frames:v', str(n)]
    cmd += ['-vf', f'scale={larg}:{alt}:in_color_matrix=bt709', '-f', 'rawvideo', '-pix_fmt', 'gray' if cinza else 'bgr24', '-']
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE)
    tam = larg * alt * canais
    try:
        while True:
            b = p.stdout.read(tam)
            if len(b) < tam:
                break
            q = np.frombuffer(b, np.uint8)
            yield q.reshape(alt, larg) if cinza else q.reshape(alt, larg, 3)
    finally:
        p.stdout.close()
        p.wait()


def so_pessoa(m):
    """Apaga manchas soltas (menores que 4% da maior área recortada)."""
    n, rot, st, _ = cv2.connectedComponentsWithStats((m > 20).astype(np.uint8))
    if n > 2:
        a = st[:, cv2.CC_STAT_AREA].copy()
        a[0] = 0
        m = np.where((a >= a.max() * .04)[rot], m, 0).astype(np.uint8)
    return m


def cria_recorte(base, saida):
    """RobustVideoMatting: usa os quadros anteriores, então a borda não treme."""
    import onnxruntime as ort
    s = ort.InferenceSession(modelo('rvm.onnx'), providers=['CPUExecutionProvider'])
    lw, lh = 720, 1280
    tmp = saida.with_suffix('.tmp.mp4')
    enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', f'{lw}x{lh}', '-r', str(FPS), '-i', '-',
                            '-c:v', 'libx264', '-g', '1', '-crf', '10', '-preset', 'veryfast', '-pix_fmt', 'gray', '-color_range', 'pc', str(tmp)],
                           stdin=subprocess.PIPE)
    rec = [np.zeros((1, 1, 1, 1), np.float32)] * 4
    razao = np.array([.4], np.float32)
    aquece = True
    for q in le_quadros(base, larg=lw, alt=lh):
        x = q[..., ::-1].astype(np.float32).transpose(2, 0, 1)[None] / 255
        for _ in range(4 if aquece else 1):                          # repete o 1º quadro até a memória do modelo assentar
            _, pha, *rec = s.run(None, dict(src=x, r1i=rec[0], r2i=rec[1], r3i=rec[2], r4i=rec[3], downsample_ratio=razao))
        aquece = False
        enc.stdin.write(so_pessoa((np.clip(pha[0, 0], 0, 1) * 255).astype(np.uint8)).tobytes())
    enc.stdin.close()
    if enc.wait():
        sys.exit('Falhou ao gravar o recorte da pessoa')
    tmp.rename(saida)


def suave(v, sigma):
    r = int(sigma * 3)
    k = np.exp(-np.arange(-r, r + 1) ** 2 / (2 * sigma ** 2))
    return np.convolve(np.pad(v, r, mode='edge'), k / k.sum(), 'valid')


def cria_cabeca(base, saida):
    """Por quadro: centro x, centro y e largura do rosto (em pixels de 1080x1920)."""
    lw, lh = 360, 640
    det = cv2.FaceDetectorYN.create(modelo('yunet.onnx'), '', (lw, lh), .6)
    achados, n, ult = [], 0, None
    for i, q in enumerate(le_quadros(base, larg=lw, alt=lh)):
        n = i + 1
        if i % 2:
            continue
        _, f = det.detect(q)
        if f is None:
            continue
        def nota(r):
            dist = 0 if ult is None else np.hypot(r[0] + r[2] / 2 - ult[0], r[1] + r[3] / 2 - ult[1]) / lw
            return r[2] * (1 - min(dist, .9))
        r = max(f, key=nota)
        ult = (r[0] + r[2] / 2, r[1] + r[3] / 2)
        achados.append((i, ult[0] * W / lw, ult[1] * H / lh, r[2] * W / lw))
    if not achados:
        saida.write_text('null')
        return
    a = np.array(achados)
    todos = np.arange(n)
    saida.write_text(json.dumps([suave(np.interp(todos, a[:, 0], a[:, c]), s).round(2).tolist() for c, s in ((1, 3), (2, 3), (3, 8))]))


def analisa(video, pasta, recorte=True, cabeca=True):
    video = Path(video)
    st = video.stat()
    chave = hashlib.sha1(f'{video.resolve()}|{st.st_size}|{st.st_mtime_ns}|v3'.encode()).hexdigest()[:12]
    c = Path(pasta) / '.cache_hyper' / chave
    c.mkdir(parents=True, exist_ok=True)
    base, mat, cab = c / 'base.mp4', c / 'recorte.mp4', c / 'cabeca.json'
    if not base.is_file():
        print('preparando o vídeo...')
        cria_base(video, base)
    if recorte and not mat.is_file():
        print('recortando a pessoa...')
        cria_recorte(base, mat)
    if cabeca and not cab.is_file():
        print('seguindo a cabeça...')
        cria_cabeca(base, cab)
    n = int(sonda(base, 'stream=nb_frames')['streams'][0]['nb_frames'])
    return dict(base=str(base), recorte=str(mat) if mat.is_file() else None, n=n,
                cabeca=json.loads(cab.read_text()) if cab.is_file() else None)
