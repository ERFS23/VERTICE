"""Procura na biblioteca, em português ou inglês.
Uso: python buscar.py dinheiro                       (todos os tipos)
     python buscar.py justica --tipo 3d_animado -n 5  (tipos: video foto fundo textura 3d_animado 3d icone)
     python buscar.py cadeado --folha folha.jpg       (salva uma folha de contato para olhar antes de escolher)"""
import argparse, json, re, subprocess, unicodedata
from pathlib import Path

R = Path(__file__).resolve().parent
# os ícones têm etiqueta em inglês; aqui fica a ponte
PT = dict(x.split(':') for x in 'dinheiro:money|justica:justice law scale|direito:law justice gavel|advogado:law gavel|juiz:gavel|tempo:time clock|relogio:clock|celular:phone smartphone|telefone:phone|casa:home house|carro:car|coracao:heart|estrela:star|fogo:fire flame|raio:zap lightning|cadeado:lock|seguranca:security shield|escudo:shield|seta:arrow|grafico:chart graph|crescimento:growth trending|queda:decrease trending-down|calendario:calendar|livro:book|estudo:book study|email:mail|mensagem:message chat|conversa:chat message|camera:camera|video:video|musica:music|microfone:mic microphone|lupa:search|buscar:search|usuario:user|pessoa:user person|equipe:users team|comprar:shopping cart|carrinho:cart|loja:store shop|cartao:credit-card|presente:gift|premio:award trophy|trofeu:trophy|alvo:target|foguete:rocket|lampada:lightbulb|ideia:lightbulb idea|cerebro:brain|robo:bot robot|ia:ai bot|codigo:code|computador:computer monitor laptop|arquivo:file|documento:file document|pasta:folder|lixeira:trash|configuracao:settings|engrenagem:settings cog|sino:bell|notificacao:bell notification|check:check|certo:check|errado:x close|alerta:alert warning|pergunta:question help|olho:eye|chave:key|link:link|mundo:globe world|mapa:map|localizacao:pin location|aviao:plane|caneta:pen|lapis:pencil|tesoura:scissors|play:play|pausa:pause|curtir:thumbs-up like|compartilhar:share|salvar:bookmark save|baixar:download|enviar:send upload|cafe:coffee|comida:food|sol:sun|lua:moon|nuvem:cloud|contrato:file signature|assinatura:signature|empresa:building|trabalho:briefcase|saude:health|desconto:percent|banco:bank landmark|porcento:percent'.split('|'))


def limpo(s):
    return re.sub(r'[^a-z0-9]+', ' ', unicodedata.normalize('NFKD', s.lower()).encode('ascii', 'ignore').decode()).split()


def busca(texto, tipo=None, n=20):
    res = []
    termos = [[t] + limpo(PT.get(t, '')) for t in limpo(texto)]
    for i in json.loads((R / 'index.json').read_text(encoding='utf-8')):
        if tipo and i['tipo'] != tipo:
            continue
        tags = i['tags'].split()
        nome = limpo(Path(i['arquivo']).stem)
        pts = 0
        for alt in termos:
            melhor = 0
            for t in alt:
                if t in nome: melhor = max(melhor, 4)
                elif t in tags: melhor = max(melhor, 3 - min(tags.index(t), 20) / 20)
                elif len(t) > 3 and any(x.startswith(t[:-1]) for x in tags): melhor = max(melhor, 1)
            if not melhor:
                break
            pts += melhor
        else:
            res.append((pts, i))
    res.sort(key=lambda x: -x[0])
    if tipo:
        return [i for _, i in res[:n]]
    por = {}                                  # sem tipo: até n de cada, para não vir só ícone
    for _, i in res:
        por.setdefault(i['tipo'], []).append(i)
    return [i for t in ('video', 'foto', '3d_animado', '3d', 'icone', 'fundo', 'textura') for i in por.get(t, [])[:n]]


def folha(itens, saida):
    from PIL import Image, ImageDraw
    L, A, C = 240, 270, 6
    o = Image.new('RGB', (C * L, -(-len(itens) // C) * A), (72, 84, 104))
    d = ImageDraw.Draw(o)
    for k, i in enumerate(itens):
        p, x, y = R / i['arquivo'], k % C * L, k // C * A
        if not p.is_file():
            d.text((x + 6, y + 6), 'nao baixado', fill='white')
        else:
            if p.suffix in ('.mp4', '.webm'):
                dec = ['-c:v', 'libvpx-vp9'] if p.suffix == '.webm' else []
                png = subprocess.run(['ffmpeg', '-v', 'error', *dec, '-ss', '0.5', '-i', p, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'], capture_output=True, check=True).stdout
                import io
                im = Image.open(io.BytesIO(png)).convert('RGBA')
            else:
                im = Image.open(p).convert('RGBA')
            im.thumbnail((L - 12, A - 34))
            o.paste(im, (x + (L - im.width) // 2, y + 4), im)
        d.text((x + 4, y + A - 26), Path(i['arquivo']).name[:38], fill='white')
    o.save(saida, quality=88)


if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('texto', nargs='+'); a.add_argument('--tipo'); a.add_argument('-n', type=int, default=8); a.add_argument('--folha')
    a = a.parse_args()
    r = busca(' '.join(a.texto), a.tipo, a.n)
    for i in r:
        print(f"{i['tipo']:<11}{i['arquivo']}" + ('' if (R / i['arquivo']).is_file() else '   (rode baixar_videos.py)'))
    if not r:
        raise SystemExit('Nada encontrado. Tente uma palavra mais simples ou em inglês.')
    if a.folha:
        folha(r, a.folha); print('folha:', a.folha)
