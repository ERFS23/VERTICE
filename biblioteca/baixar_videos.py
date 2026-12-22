"""Baixa os B-rolls de videos.json (Pexels), já cortados em 9:16, 30 fps e sem áudio, e tira uma foto de cada um.
Uso: python baixar_videos.py            (todos)
     python baixar_videos.py dinheiro   (só os que combinam com a busca)"""
import json, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SEGUNDOS = 8


def foto(video):
    jpg = AQUI / 'fotos' / (video.stem + '.jpg')
    if not jpg.is_file():
        jpg.parent.mkdir(exist_ok=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', '1.5', '-i', video, '-frames:v', '1', '-q:v', '2', jpg], check=True)


def baixar(v):
    out = AQUI / v['arquivo']
    if out.is_file() and out.stat().st_size > 0:
        foto(out)
        return None
    out.parent.mkdir(exist_ok=True)
    cru, tmp = out.with_suffix('.cru'), out.with_suffix('.parcial.mp4')
    try:
        subprocess.run(['curl', '-sSfL', '--retry', '3', '--max-time', '180', '-o', cru, v['mp4']], check=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', cru, '-t', str(SEGUNDOS), '-an', '-vf',
                        'fps=30,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1',
                        '-c:v', 'libx264', '-crf', '23', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', tmp], check=True)
        tmp.rename(out)
        foto(out)
    except subprocess.CalledProcessError as e:
        return f"{v['arquivo']}: {e}"
    finally:
        cru.unlink(missing_ok=True)
        tmp.unlink(missing_ok=True)


if __name__ == '__main__':
    termos = [t.lower() for t in sys.argv[1:]]
    lista = [v for v in json.loads((AQUI / 'videos.json').read_text(encoding='utf-8'))
             if all(t in v['tags'] or t in v['arquivo'] for t in termos)]
    with ThreadPoolExecutor(3) as ex:
        erros = [e for e in ex.map(baixar, lista) if e]
    print(f'{len(lista) - len(erros)} de {len(lista)} vídeos prontos em {AQUI / "videos"}')
    if erros:
        sys.exit('Falharam:\n' + '\n'.join(erros))
