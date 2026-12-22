"""Trilha final: voz a -14 LUFS, efeitos da biblioteca SFX (com ganho e pico já medidos), música e pico real até -1 dBTP."""
import json, math, re, subprocess, sys
from pathlib import Path

LIMPA_GRAVE = ('whoosh', 'click', 'ui_popup', 'button', 'camera')
IMPACTO = ('riser_hit', 'sub_drop', 'horn')
# elemento -> classe; prioridade menor ganha quando dois brigam pelo mesmo instante. Legenda e troca de câmera ficam mudas.
AUTO = dict(big=('sub_drop', 1), counter=('riser_hit', 1), screen=('whoosh', 2), photos=('whoosh', 2), cards=('ui_popup', 2), notification=('ui_popup', 2),
            badge=('ui_popup', 3), chart=('whoosh', 3), cone=('whoosh', 3), asset=('ui_popup', 4), face_blocks=('glitch', 2), confetti=('ui_popup', 3))


def acha_sfx(base, spec):
    if spec.get('sfx_dir'):
        c = [(base / spec['sfx_dir'] / 'index.json')]
    else:
        c = sorted((Path.home() / '.claude').glob('**/sfx-furion/sfx/index.json')) + sorted(Path('/mnt').glob('**/sfx-furion/sfx/index.json') if Path('/mnt').is_dir() else [])
    return next((p for p in c if p.is_file()), None)


def automatico(eventos, cameras):
    """Sugere efeitos pelas regras do sfx-furion: no máximo 2 impactos, um a cada ~2,5 s, nunca em legenda."""
    q = []
    for c in cameras:
        if c.get('transition') in ('flash', 'whip', 'invert') and c['t'] > .2:
            q.append((1.5, c['t'], 'glitch' if c['transition'] == 'invert' else 'whoosh'))
    for e in eventos:
        if e['type'] == 'button':
            q.append((0, e.get('click', e['t0'] + min(1.0, (e['t1'] - e['t0']) * .5)), 'button'))
        elif e['type'] == 'handle':
            if e.get('outro') and e.get('button', True):
                q.append((0, e['t0'] + 1.8, 'button'))
        elif e['type'] == 'checklist':
            q += [(0, i.get('t', e['t0'] + .3 * (k + 1)) + .1, 'click') for k, i in enumerate(e['items'])]
        elif e['type'] in AUTO and not e.get('mute'):
            c, p = AUTO[e['type']]
            q.append((p, e['t0'] + (e.get('dur', 1.4) if c == 'riser_hit' else .05), c))
    out, impactos = [], 0
    for p, t, c in sorted(q):
        if c in IMPACTO and impactos >= 2:
            c = 'whoosh'
        # interface (botão, checklist) convive de perto com o resto; os demais respeitam ~2,4 s entre si
        if all(abs(t - o['t']) >= (.25 if p == 0 and o['p'] == 0 else .5 if 0 in (p, o['p']) else 2.4) for o in out):
            out.append(dict(som=c, t=t, p=p))
            impactos += c in IMPACTO
    return sorted(out, key=lambda o: o['t'])


def resolve(lista, base, indice):
    out, uso = [], {}
    for s in sorted(lista, key=lambda s: s['t']):
        if 'file' in s:
            f = base / s['file']
            if not f.is_file():
                sys.exit(f'SFX não encontrado: {f}')
            out.append((f, s['t'] - s.get('peak', 0), s.get('gain_db', -12), False))
            continue
        if indice is None:
            sys.exit('Biblioteca de SFX não encontrada. Instale o plugin sfx-furion ou informe "sfx_dir" no spec.')
        ind = json.loads(indice.read_text(encoding='utf-8'))
        if s['som'] not in ind:
            sys.exit(f"Classe de SFX desconhecida: {s['som']}. Existem: {', '.join(ind)}")
        op = [o for o in ind[s['som']] if o['peak_s'] <= s['t'] + .02] or [min(ind[s['som']], key=lambda o: o['peak_s'])]
        op = sorted(op, key=lambda o: (uso.get(o['file'], 0), o['dur']) if s['som'] != 'riser_hit' else (uso.get(o['file'], 0), abs(o['peak_s'] - 1.6)))
        o = op[0]
        uso[o['file']] = uso.get(o['file'], 0) + 1
        out.append((indice.parent / o['file'], s['t'] - o['peak_s'], o['gain_db'] + s.get('gain_db', 0), s['som'] in LIMPA_GRAVE))
    return out


def mede(arq, ini=()):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(arq), '-map', '0:a:0', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'],
                       capture_output=True, text=True, check=True)
    return {k: float(v) for k, v in json.loads(re.search(r'\{[^{}]*\}\s*$', r.stderr.strip())[0]).items() if k != 'normalization_type'}


def monta(video, tem_voz, total, sfx, musica, saida):
    ent, fil, nomes = [], [], []
    if tem_voz:
        m = mede(video)
        ent += ['-i', str(video)]
        if math.isfinite(m['input_i']) and m['input_i'] > -60:
            fil.append(f"[0:a:0]aresample=48000,loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
                       f":measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true,aresample=48000,aformat=channel_layouts=stereo,apad[v]")
        else:
            fil.append('[0:a:0]aresample=48000,aformat=channel_layouts=stereo,apad[v]')
    else:
        ent += ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']
        fil.append('[0:a]anull[v]')
    nomes.append('[v]')
    for f, ini, g, grave in sfx:
        i = len(nomes)
        ent += ['-i', str(f)]
        corta = f'atrim=start={-ini:.3f},asetpts=PTS-STARTPTS,' if ini < 0 else ''
        fil.append(f"[{i}:a]aresample=48000,aformat=channel_layouts=stereo,{corta}{'highpass=f=120,' if grave else ''}volume={g}dB,adelay={max(0, int(ini * 1000))}:all=1[a{i}]")
        nomes.append(f'[a{i}]')
    if musica:
        i = len(nomes)
        ent += ['-stream_loop', '-1', '-i', str(musica[0])]
        fil.append(f"[{i}:a]aresample=48000,aformat=channel_layouts=stereo,volume={musica[1]}dB,afade=t=in:d=0.4,afade=t=out:st={max(0, total - 1):.2f}:d=1[a{i}]")
        nomes.append(f'[a{i}]')
    fil.append(f"{''.join(nomes)}amix=inputs={len(nomes)}:duration=first:normalize=0,atrim=0:{total:.4f}[m]")
    tmp = saida.with_suffix('.mix.wav')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *ent, '-filter_complex', ';'.join(fil), '-map', '[m]', '-c:a', 'pcm_f32le', '-t', f'{total:.4f}', str(tmp)], check=True)
    m = mede(tmp)
    g = -14 - m['input_i'] if (tem_voz or musica) and math.isfinite(m['input_i']) else 0
    # limitador em 192 kHz para segurar também o pico entre amostras; folga extra para a compressão AAC
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(tmp), '-af', f'volume={g:.2f}dB,aresample=192000,alimiter=limit=0.8:level=false:attack=2:release=60,aresample=48000',
                    '-c:a', 'aac', '-b:a', '256k', str(saida)], check=True)
    tmp.unlink()
