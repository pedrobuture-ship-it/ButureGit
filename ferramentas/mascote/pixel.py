#!/usr/bin/env python3
"""Leva os desenhos aprovados (arte/) para a grade de 128x128 pixels, sem fundo e com paleta fixa.

    S="uv run --with pillow --with numpy python -I ferramentas/mascote/pixel.py"
    $S paleta arte/*.png > paleta.txt     # cores de todas as poses aprovadas
    $S atlas                              # gera src/lemure/poses.png
"""
import pathlib, sys

import numpy as np
from PIL import Image

LADO = 128
CELULA = 8
# A mesma para todas as poses, para nenhuma mudar de cor. Vem do comando `paleta`.
ARQUIVO_PALETA = pathlib.Path(__file__).with_name("paleta.txt")
PRETO = (0, 0, 0, 255)


def celulas(caminho):
    """Uma cor por célula (a mediana do miolo) e onde é fundo magenta."""
    im = np.asarray(Image.open(caminho).convert("RGB").resize((LADO * CELULA,) * 2, Image.LANCZOS)).astype(int)
    blocos = im.reshape(LADO, CELULA, LADO, CELULA, 3).transpose(0, 2, 1, 3, 4)
    r, g, b = blocos[..., 0], blocos[..., 1], blocos[..., 2]
    # O desenho tem tons quase neutros ou azuis: vermelho e azul altos com pouco verde só no fundo.
    magenta = (np.minimum(r, b) - g) > 60
    fundo = magenta.mean(axis=(2, 3)) > 0.5
    cor = np.zeros((LADO, LADO, 3), int)
    for y in range(LADO):
        for x in range(LADO):
            bons = blocos[y, x][~magenta[y, x]]
            if len(bons):
                cor[y, x] = np.median(bons, axis=0)
    # Tira o reflexo do magenta que sobra no contorno.
    sobra = np.maximum(0, np.minimum(cor[..., 0], cor[..., 2]) - cor[..., 1] - 4)
    cor[..., 0] -= sobra
    cor[..., 2] -= sobra
    cor[cor.max(axis=-1) < 20] = 0
    return cor, fundo


def eixos(c):
    """Matiz pesa mais que brilho: o azul do lenço e o ruivo dos ombros não podem virar cinza."""
    c = c.astype(float)
    return np.stack([c.sum(-1) / 3, (c[..., 0] - c[..., 2]) * 1.5, (2 * c[..., 1] - c[..., 0] - c[..., 2]) * 0.8], -1)


def sugerir(caminhos, n=32):
    pts = np.vstack([cor[~fundo] for cor, fundo in map(celulas, caminhos)])
    e = eixos(pts)
    # Começa por cores distantes entre si, para as raras (azul, ruivo) terem lugar.
    centros = [e[e[:, 0].argmin()]]
    while len(centros) < n:
        d = np.min([np.linalg.norm(e - c, axis=1) for c in centros], axis=0)
        centros.append(e[d.argmax()])
    centros = np.array(centros)
    for _ in range(25):
        dono = np.linalg.norm(e[:, None] - centros[None], axis=2).argmin(1)
        centros = np.array([e[dono == i].mean(0) if (dono == i).any() else centros[i] for i in range(n)])
    cores = {tuple(int(v) for v in np.median(pts[dono == i], axis=0)) for i in range(n) if (dono == i).any()} | {(0, 0, 0)}
    return sorted(cores, key=sum)


# O ponto vermelho do teclado sai rosado e some na redução: (x, y, largura, altura) em cada pose.
VERMELHO = {nome: [(36, 114, 2, 2), (40, 112, 3, 1)] for nome in ("codar-a", "codar-b")}


def grade(caminho):
    cor, fundo = celulas(caminho)
    paleta = np.array([[int(l[i:i + 2], 16) for i in (0, 2, 4)] for l in ARQUIVO_PALETA.read_text().split()])
    rgb = paleta[np.linalg.norm(eixos(cor)[:, :, None] - eixos(paleta)[None, None], axis=-1).argmin(-1)]
    for x, y, largura, altura in VERMELHO.get(pathlib.Path(caminho).stem, []):
        rgb[y:y + altura, x:x + largura] = (222, 52, 46)
    return np.dstack([rgb, np.where(fundo, 0, 255)]).astype("uint8")


# A mesma ordem de POSES em src/lemure/animacao.ts.
POSES = ("parado", "ansioso-a", "ansioso-b", "acena-a", "acena-b", "feliz-a", "feliz-b", "triste",
         "sono-bocejo", "sono-dormindo", "danca-a", "danca-b", "danca-c", "apanhou", "tonto",
         "codar-a", "codar-b", "fala-a", "fala-b", "aponta-lado", "aponta-cima", "aponta-baixo", "caderno")


def atlas():
    aqui = pathlib.Path(__file__).parent
    destino = aqui.parents[1] / "src" / "lemure" / "poses.png"
    Image.fromarray(np.hstack([grade(aqui / "arte" / f"{n}.png") for n in POSES])).save(destino, optimize=True)
    print(destino, destino.stat().st_size, "bytes")


if __name__ == "__main__":
    if sys.argv[1:2] == ["paleta"]:
        print("\n".join("%02x%02x%02x" % c for c in sugerir(sys.argv[2:])))
    elif sys.argv[1:2] == ["atlas"]:
        atlas()
    else:
        sys.exit(__doc__)
