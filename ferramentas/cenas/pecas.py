#!/usr/bin/env python3
"""Leva os desenhos das cenas (arte/) para peças pequenas e sem fundo, em src/cenas/.

    uv run --with pillow --with numpy python -I ferramentas/cenas/pecas.py
"""
import importlib.util
import pathlib

import numpy as np
from PIL import Image

AQUI = pathlib.Path(__file__).resolve().parent
ARTE, PECAS = AQUI / "arte", AQUI.parents[1] / "src" / "cenas"

# A redução, o notebook e o trackball são os mesmos do escritório.
_spec = importlib.util.spec_from_file_location("escritorio", AQUI.parent / "escritorio" / "pecas.py")
escritorio = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(escritorio)
escritorio.ARTE = ARTE


def azul(r, g, b):
    return (b >= r + 10) & (b >= g + 5)


# Onde procurar a camisa em cada estação nova, em pontos da grade. O cinza do notebook também é azulado: ele fica de fora.
escritorio.ROUPA["guardando"] = ([(98, 36), (168, 36), (168, 116), (143, 116), (143, 110), (109, 110), (104, 84), (98, 84)], azul)
escritorio.ROUPA["arrancou"] = ([(80, 30), (175, 30), (175, 116), (143, 116), (143, 110), (80, 110)], azul)
# Os da reunião: sem as orelhas, o braço da cadeira e o notebook.
escritorio.ROUPA["sentado"] = ([(12, 32), (69, 32), (69, 80), (54, 84), (54, 91), (20, 91), (20, 75), (12, 75)], azul)
escritorio.ROUPA["mao"] = ([(14, 32), (72, 32), (72, 80), (56, 84), (56, 91), (25, 91), (25, 60), (14, 60)], azul)
escritorio.ROUPA["digitando"] = ([(16, 38), (75, 38), (75, 80), (55, 84), (40, 84), (38, 67), (16, 67)], azul)

# Folha → (colunas, linhas, grupos). Cada grupo tem a mesma medida e o pé no mesmo lugar: (largura, {nome: casa}).
FOLHAS = {
    "folga": (1, 1, [(200, {"folga": 0})]),
    "varrendo": (1, 1, [(170, {"varrendo": 0})]),
    "lupa": (1, 1, [(150, {"lupa": 0})]),
    "cesto": (1, 1, [(160, {"cesto": 0})]),
    # A corrida do entregador, em quatro passos.
    "corrida-carregando": (2, 2, [(110, {f"levando-{i + 1}": i for i in range(4)})]),
    "corrida-vazio": (2, 2, [(100, {f"voltando-{i + 1}": i for i in range(4)})]),
    "reuniao": (2, 2, [(100, {"sentado": 0, "mao": 1, "digitando": 2}), (240, {"mesa": 3})]),
    "janelas": (3, 1, [(72, {"janela-manha": 0, "janela-tarde": 1, "janela-noite": 2})]),
    "arquivista": (2, 1, [(150, {"arquivista-a": 0, "arquivista-b": 1})]),
    "revisor": (2, 1, [(130, {"revisor-a": 0, "revisor-b": 1})]),
}


def justo(parte):
    ys, xs = np.nonzero(~escritorio.magenta(np.asarray(parte).astype(int)))
    return parte.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))


def main():
    PECAS.mkdir(exist_ok=True)
    feitas = {}
    for folha, (colunas, linhas, grupos) in FOLHAS.items():
        if not (ARTE / f"{folha}.png").exists():
            print("falta", folha)
            continue
        im = Image.open(ARTE / f"{folha}.png").convert("RGB")
        w, h = im.width // colunas, im.height // linhas
        for largura, casas in grupos:
            partes = {n: justo(im.crop((c % colunas * w, c // colunas * h, c % colunas * w + w, c // colunas * h + h)))
                      for n, c in casas.items()}
            lw, lh = max(p.width for p in partes.values()), max(p.height for p in partes.values())
            for nome, parte in partes.items():
                tela = Image.new("RGB", (lw, lh), (255, 0, 255))
                tela.paste(parte, ((lw - parte.width) // 2, lh - parte.height))
                feitas[nome] = escritorio.reduzir(tela, largura, max(1, round(largura * lh / lw)))

    for nome in ("guardando", "arrancou"):
        peca = escritorio.estacao(nome)
        feitas[f"{nome}-roupa"] = escritorio.roupa(peca, nome)
        # Em "arrancou" o notebook está fechado: só o ponto vermelho, como em quem dorme.
        feitas[nome] = escritorio.equipar(peca, "dormindo" if nome == "arrancou" else nome)

    # Os da reunião também mudam de cor por projeto.
    for nome in ("sentado", "mao", "digitando"):
        feitas[f"{nome}-roupa"] = escritorio.roupa(feitas[nome], nome)

    for nome, p in feitas.items():
        Image.fromarray(p).save(PECAS / f"{nome}.png", optimize=True)
    print(len(feitas), "peças,", sum(f.stat().st_size for f in PECAS.glob("*.png")) // 1024, "KB")


if __name__ == "__main__":
    main()
