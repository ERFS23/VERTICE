"""Monta as pastas 3d/ e icones/ a partir dos pacotes originais e escreve o index.json com etiquetas em português.
Uso: python montar_indice.py PASTA_FLUENT PASTA_3DICONS PASTA_ICONES_PNG TAGS_LUCIDE EMOJIBASE_PT   (tudo do zero)
     python montar_indice.py                                                                       (só refaz videos, fotos, fundos, 3d_animado)"""
import json, re, sys, unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

R = Path(__file__).resolve().parent.parent
TRES = dict(x.split(':') for x in """3d-coin:moeda dinheiro|3d:tres d|at:arroba email|axe:machado|back:voltar seta|backward:retroceder|bag:sacola compra loja|battery:bateria energia|blender:blender|bookmark-fav:salvar favorito|bookmark:salvar marcador|boy:menino homem pessoa|brush:pincel|bucket:balde tinta|bulb:lampada ideia luz|calculator:calculadora conta imposto|calender:calendario data prazo|camera:camera foto|can:lata|card:cartao credito pagamento|chart:grafico crescimento resultado|chat-bubble:balao conversa mensagem|chat-text:conversa mensagem texto|chat:conversa mensagem|chess:xadrez estrategia|circle:circulo|clock:relogio tempo hora|color-palette:paleta cores|computer:computador|copy:copiar|crown:coroa rei autoridade|cube:cubo|cup:taca vitoria|dollar:dolar dinheiro|eth:ethereum cripto|euro:euro dinheiro|explorer:bussola direcao|eyedropper:conta-gotas|fav-folder:pasta favorita|figma:figma|file-fav:arquivo favorito|file-plus:novo arquivo|file-text:documento contrato texto|file:arquivo documento|fire:fogo viral quente|flag:bandeira meta|flash:raio energia rapido|folder:pasta|forward:avancar|gift:presente bonus oferta|girl:menina mulher pessoa|glass:oculos|gym:academia halter forca|headphone:fone audio|heart:coracao amor curtida|key:chave acesso segredo|lab:laboratorio teste|link:link corrente|location:localizacao|lock:cadeado seguranca bloqueio|locker:cofre seguranca|magic-trick:magica cartola|mail:email carta|map-pin:mapa localizacao|medal:medalha premio|megaphone:megafone anuncio|mic:microfone podcast audio|minecraft:minecraft jogo|mobile:celular telefone|money-bag:saco de dinheiro lucro|money:dinheiro notas|moon:lua noite|music:musica nota|new-folder:nova pasta|next:proximo|notebook:caderno estudo|notify-heart:notificacao curtida coracao|paint-brush:pincel|paint-kit:kit pintura|pause:pausa|pencil:lapis escrever|phone-end:desligar telefone|phone-incoming:ligacao recebida|phone-missing:ligacao perdida|phone-only:telefone ligacao|phone-outgoing:ligacao feita|phone-ringing:telefone tocando|picture:imagem foto|pin:alfinete fixar|play:play video assistir|plus:mais adicionar|pound:libra dinheiro|puzzle:quebra-cabeca solucao|rocket:foguete crescimento lancamento|roll-brush:rolo pintura|rupee:rupia|scissor:tesoura corte|setting:engrenagem configuracao|sheild:escudo protecao seguranca|sphere:esfera|star:estrela avaliacao|sun:sol dia|takeaway-cup:copo cafe|target:alvo meta foco|tea-cup:xicara cafe|text:texto letra|thumb-down:nao curtir ruim|thumb-up:curtir like bom|tick:check certo aprovado|toggle:botao ligar|tool:ferramenta|trash-can:lixeira apagar|travel:mala viagem|trophy:trofeu vitoria premio|umbrella:guarda-chuva protecao|video-camera:filmadora video|wallet:carteira dinheiro|wifi:wifi internet|yuan:yuan|zoom:lupa zoom buscar""".split('|'))
ANIM = dict(x.split(':') for x in """alvo:meta foco objetivo|arroba:email perfil instagram|balanca:justica direito lei advogado|balao_chat:conversa mensagem whatsapp|cadeado:seguranca bloqueio segredo|calendario:data prazo agenda|celular:telefone rede social|check:certo aprovado sim|cifrao:dinheiro dolar|coracao:amor curtida|coroa:rei autoridade|cubo_vidro:cubo abstrato|diamante:valor premium joia|engrenagem:processo sistema configuracao|esfera_cromada:abstrato bola|estrela:avaliacao destaque|exclamacao:atencao alerta|foguete:crescimento lancamento|grafico_barras:crescimento resultado vendas|hashtag:rede social|ia:inteligencia artificial tecnologia|interrogacao:duvida pergunta|livro:estudo lei curso|lupa:buscar analisar|martelo:juiz justica direito sentenca lei|megafone:anuncio divulgar|moeda_dolar:dinheiro|moeda_real:dinheiro real|mola:abstrato|numero_1:primeiro lider|play:video youtube assistir|porcento:desconto taxa|raio:energia rapido|seta_baixo:queda cair|seta_cima:subir crescer|seta_direita:proximo avancar|sino:notificacao aviso|toro:abstrato anel|trofeu:vitoria premio|xis:errado nao erro""".split('|'))


def limpo(s):
    s = unicodedata.normalize('NFKD', s.lower()).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()


def item(arq, tipo, tags, fonte):
    return dict(arquivo=str(arq.relative_to(R)), tipo=tipo, tags=limpo(tags), fonte=fonte)


def converte(par):
    png, webp, recorta = par
    if webp.is_file():
        return
    tmp = webp.with_suffix('.parcial')
    im = Image.open(png).convert('RGBA')
    if recorta:
        im = im.crop(im.getbbox())
    webp.parent.mkdir(exist_ok=True)
    im.save(tmp, 'WEBP', quality=92, method=4, lossless=not recorta)
    tmp.rename(webp)


def pacotes(fluent, tres, icones, tags_lucide, emoji_pt):
    pt = {}
    for e in json.loads(Path(emoji_pt).read_text(encoding='utf-8')):
        for x in [e] + e.get('skins', []):
            pt[x['hexcode'].replace('-FE0F', '').lower()] = e['label'] + ' ' + ' '.join(e.get('tags', []))
    out, sem, fila = [], 0, []
    for p in sorted(Path(fluent).glob('*.png')):
        meta = json.loads(p.with_suffix('.json').read_text(encoding='utf-8'))
        t = pt.get(meta['unicode'].replace(' ', '-').replace('-fe0f', '').lower(), '')
        sem += not t
        nome = limpo(meta['cldr']).replace(' ', '_') or limpo(p.stem).replace(' ', '_')
        q = R / '3d' / f'emoji_{nome}.webp'
        fila.append((p, q, True))
        out.append(item(q, '3d', f"{t} {meta['cldr']} {' '.join(meta['keywords'])}", 'Fluent Emoji (Microsoft, MIT)'))
    print('emojis sem etiqueta em português:', sem)
    for p in sorted(Path(tres).glob('*.png')):
        slug, est = p.stem.split('__')
        q = R / '3d' / f"icone_{slug.replace('-', '_')}_{est}.webp"
        fila.append((p, q, True))
        out.append(item(q, '3d', f"{TRES[slug]} {slug} {dict(color='colorido', premium='premium preto dourado', gradient='degrade')[est]}", '3dicons (CC0)'))
    lt = json.loads(Path(tags_lucide).read_text(encoding='utf-8'))
    (R / 'icones').mkdir(exist_ok=True)
    for p in sorted(Path(icones).glob('*.png')):
        q = R / 'icones' / (p.stem + '.webp')
        fila.append((p, q, False))
        out.append(item(q, 'icone', f"{p.stem} {' '.join(lt[p.stem])}", 'Lucide (ISC)'))
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(converte, fila))
    return out


if __name__ == '__main__':
    idx = R / 'index.json'
    fixos = pacotes(*sys.argv[1:]) if len(sys.argv) > 1 else [i for i in json.loads(idx.read_text(encoding='utf-8')) if i['tipo'] in ('3d', 'icone')]
    vids = json.loads((R / 'videos.json').read_text(encoding='utf-8'))
    novos = [dict(arquivo=v['arquivo'], tipo='video', tags=v['tags'], fonte=f"{v['autor']} (Pexels) {v['pagina']}") for v in vids]
    novos += [dict(arquivo=v['arquivo'].replace('videos/', 'fotos/').replace('.mp4', '.jpg'), tipo='foto', tags=v['tags'], fonte=f"{v['autor']} (Pexels) {v['pagina']}") for v in vids]
    novos += [item(p, '3d_animado', p.stem + ' ' + ANIM.get(p.stem, ''), 'próprio') for p in sorted((R / '3d_animado').glob('*.webm'))]
    novos += [item(p, 'textura' if p.stem.startswith('sobrepor') else 'fundo', p.stem, 'próprio') for p in sorted((R / 'fundos').glob('*.mp4'))]
    tudo = novos + fixos
    idx.write_text('[\n' + ',\n'.join(json.dumps(i, ensure_ascii=False) for i in tudo) + '\n]\n', encoding='utf-8')
    from collections import Counter
    print(len(tudo), dict(Counter(i['tipo'] for i in tudo)))
