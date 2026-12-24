#!/usr/bin/env python3
"""Leva os desenhos do escritório (arte/) para peças pequenas e sem fundo, em src/escritorio/.

    uv run --with pillow --with numpy python -I ferramentas/escritorio/pecas.py
"""
import pathlib

import numpy as np
from PIL import Image, ImageDraw

AQUI = pathlib.Path(__file__).parent
ARTE, PECAS = AQUI / "arte", AQUI.parents[1] / "src" / "escritorio"
# Cada ponto da grade vem de um bloco deste lado.
BLOCO = 8
# Recorte comum das estações, para mesa e cadeira caírem no mesmo lugar em todas. Cada ponto vale 4 do desenho.
ESTACAO, LADO_ESTACAO = (80, 128, 960, 976), (220, 212)
# Segundo quadro = o primeiro com só esta parte trocada: a mesa não treme e o B da camisa não some.
MEXE = {
    "codando-b": ("codando-a", [(315, 355, 455, 452), (470, 495, 612, 592)]),
    "acenando-b": ("acenando-a", [(648, 128, 792, 396)]),
}
# Na folha de objetos: onde está cada um e a largura que terá na cena.
OBJETOS = {
    "pilha": ((125, 80, 305, 248), 36),
    "folhas": ((405, 95, 895, 240), 96),
    "caixa-1": ((135, 352, 292, 492), 40),
    "caixa-2": ((392, 285, 552, 498), 40),
    "caixa-3": ((636, 278, 918, 498), 74),
    "mural": ((130, 538, 582, 774), 86),
    "tomada": ((708, 804, 866, 990), 28),
}
# A roupa de cada estação, que o app pinta com uma cor por projeto: onde procurar (em pontos da grade) e que cor é.
# No moletom, cinza como o pelo, o contorno contorna a cabeça.
ROUPA = {
    "codando": ([(98, 56), (172, 56), (172, 108), (98, 108)], lambda r, g, b: (b >= r + 10) & (b >= g + 5)),
    "acenando": ([(95, 25), (178, 25), (178, 108), (95, 108)], lambda r, g, b: (g > r + 8) & (g >= b)),
    "normal": ([(108, 60), (152, 60), (152, 102), (108, 102)], lambda r, g, b: (r > g + 4) & (g > b + 1) & (r < 135)),
    "dormindo": (
        [(70, 106), (74, 98), (84, 92), (92, 96), (98, 104), (110, 104), (118, 96), (126, 86), (128, 76), (124, 68),
         (133, 63), (143, 68), (149, 77), (156, 87), (161, 101), (163, 115), (140, 117), (100, 118), (72, 114)],
        lambda r, g, b: (r + g + b > 210) & (r + g + b < 560) & (abs(r - b) < 14) & (abs(r - g) < 12),
    ),
}
# A sala perde o teto alto: fica a viga de baixo e, dela em diante, a parede e o piso.
TETO, PAREDE, ESCALA_SALA = (166, 196), (298, 668), 0.845


def magenta(rgb):
    return (np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1]) > 60


def reduzir(im, largura, altura):
    """Uma cor por bloco (a mediana do que não é fundo); o bloco é fundo se a maior parte for."""
    a = np.asarray(im.convert("RGB").resize((largura * BLOCO, altura * BLOCO), Image.LANCZOS)).astype(int)
    blocos = a.reshape(altura, BLOCO, largura, BLOCO, 3).transpose(0, 2, 1, 3, 4)
    fundo = magenta(blocos)
    cor = np.zeros((altura, largura, 3), int)
    for y in range(altura):
        for x in range(largura):
            bons = blocos[y, x][~fundo[y, x]]
            if len(bons):
                cor[y, x] = np.median(bons, axis=0)
    # Tira o reflexo do magenta que sobra no contorno.
    sobra = np.maximum(0, np.minimum(cor[..., 0], cor[..., 2]) - cor[..., 1] - 8)
    cor[..., 0] -= sobra
    cor[..., 2] -= sobra
    return np.dstack([cor, np.where(fundo.mean(axis=(2, 3)) > 0.5, 0, 255)]).astype("uint8")


def estacao(nome):
    im = Image.open(ARTE / f"{nome}.png").convert("RGB")
    if nome in MEXE:
        base, partes = MEXE[nome]
        quadro = Image.open(ARTE / f"{base}.png").convert("RGB")
        for caixa in partes:
            quadro.paste(im.crop(caixa), caixa[:2])
        im = quadro
    return reduzir(im.crop(ESTACAO), *LADO_ESTACAO)


# Em pontos da grade: a tampa do notebook aberto e onde fica o trackball.
TAMPA = [(41, 81), (97, 81), (107, 119), (52, 121)]
TRACKBALL = (133, 114)


def trackball():
    """No estilo do Marble: corpo prateado, um botão de cada lado e a bola vermelha no meio."""
    im = Image.new("RGBA", (28, 16))
    d = ImageDraw.Draw(im)
    d.ellipse([0, 4, 27, 15], fill=(176, 179, 188), outline=(34, 34, 42))
    d.arc([2, 5, 25, 13], 190, 350, fill=(228, 230, 236))
    d.line([(7, 6), (6, 13)], fill=(108, 110, 122))
    d.line([(20, 6), (21, 13)], fill=(108, 110, 122))
    d.ellipse([7, 2, 20, 12], fill=(96, 98, 108))
    d.ellipse([8, 0, 19, 10], fill=(188, 34, 48), outline=(96, 12, 28))
    d.rectangle([11, 2, 12, 3], fill=(255, 176, 176))
    return im


def equipar(peca, nome):
    """O notebook preto fosco com a marca inclinada e o ponto vermelho, e o trackball na mesa."""
    peca = peca.copy()
    if nome == "dormindo":
        im = Image.fromarray(peca)
        ImageDraw.Draw(im).rectangle([111, 121, 113, 122], fill=(226, 40, 52, 255))
    else:
        area = Image.new("1", (peca.shape[1], peca.shape[0]))
        ImageDraw.Draw(area).polygon(TAMPA, fill=1)
        rgb = peca[..., :3].astype(int)
        # Só os cinzas da tampa: o que passa na frente dela (mão, caneca) não escurece.
        tampa = np.asarray(area) & (peca[..., 3] > 0) & (rgb.max(-1) - rgb.min(-1) < 18) & (rgb.max(-1) < 120)
        peca[..., :3][tampa] = (rgb[tampa] * 0.62).astype("uint8")
        im = Image.fromarray(peca)
        d = ImageDraw.Draw(im)
        d.line([(77, 93), (88, 89)], fill=(196, 198, 206, 255), width=2)
        d.rectangle([89, 85, 91, 87], fill=(226, 40, 52, 255))
    im.alpha_composite(trackball(), TRACKBALL)
    return np.asarray(im).copy()


def roupa(peca, nome):
    """Branco onde é roupa, transparente no resto."""
    contorno, cor = ROUPA[nome.split("-")[0]]
    area = Image.new("1", (peca.shape[1], peca.shape[0]))
    ImageDraw.Draw(area).polygon(contorno, fill=1)
    r, g, b = (peca[..., i].astype(int) for i in range(3))
    mascara = np.asarray(area) & cor(r, g, b) & (peca[..., 3] > 0)
    saida = np.zeros_like(peca)
    saida[mascara] = 255
    return saida


def main():
    PECAS.mkdir(exist_ok=True)
    feitas = {n: estacao(n) for n in ("codando-a", "codando-b", "acenando-a", "acenando-b", "normal", "dormindo")}
    mascaras = {f"{n}-roupa": roupa(p, n) for n, p in feitas.items()}
    feitas = {n: equipar(p, n) for n, p in feitas.items()} | mascaras
    folha = Image.open(ARTE / "objetos.png").convert("RGB")
    for nome, (caixa, largura) in OBJETOS.items():
        parte = folha.crop(caixa)
        # Justa no desenho, para a posição na cena não depender da folga do recorte.
        ys, xs = np.nonzero(~magenta(np.asarray(parte).astype(int)))
        parte = parte.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
        feitas[nome] = reduzir(parte, largura, max(1, round(largura * parte.height / parte.width)))

    # Sem paleta comum: ela apagava as cores raras (o B vermelho, os olhos, o amarelo do post-it).
    for nome, p in feitas.items():
        Image.fromarray(p).save(PECAS / f"{nome}.png", optimize=True)

    sala = Image.open(ARTE / "sala.png").convert("RGB")
    inteira = Image.new("RGB", (sala.width, TETO[1] - TETO[0] + PAREDE[1] - PAREDE[0]))
    inteira.paste(sala.crop((0, TETO[0], sala.width, TETO[1])), (0, 0))
    inteira.paste(sala.crop((0, PAREDE[0], sala.width, PAREDE[1])), (0, TETO[1] - TETO[0]))
    inteira.resize((round(inteira.width * ESCALA_SALA), round(inteira.height * ESCALA_SALA)), Image.BOX).save(PECAS / "sala.png", optimize=True)
    print(len(list(PECAS.glob("*.png"))), "peças,", sum(f.stat().st_size for f in PECAS.glob("*.png")) // 1024, "KB")


if __name__ == "__main__":
    main()
