#!/usr/bin/env python3
"""Monta o ícone do app: o rosto do lêmure (fundo magenta) sobre um quadrado arredondado.

    uv run --with pillow --with numpy python -I ferramentas/mascote/icone.py rosto.png saida.png [#cor]
"""
import sys

import numpy as np
from PIL import Image, ImageDraw


def icone(rosto, cor):
    im = np.asarray(Image.open(rosto).convert("RGB")).astype(int)
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    fundo = (np.minimum(r, b) - g) > 60
    # Tira o reflexo magenta que sobra no contorno.
    sobra = np.maximum(0, np.minimum(r, b) - g - 8)
    limpo = np.dstack([r - sobra, g, b - sobra, np.where(fundo, 0, 255)]).astype("uint8")
    cabeca = Image.fromarray(limpo)
    cabeca = cabeca.crop(cabeca.getbbox())
    largura = 750
    cabeca = cabeca.resize((largura, round(cabeca.height * largura / cabeca.width)), Image.LANCZOS)

    mascara = Image.new("L", (1024, 1024), 0)
    ImageDraw.Draw(mascara).rounded_rectangle((64, 64, 960, 960), 208, fill=255)
    tela = Image.new("RGBA", (1024, 1024), cor)
    # A base do lenço encosta na borda de baixo.
    tela.alpha_composite(cabeca, ((1024 - cabeca.width) // 2, 972 - cabeca.height))
    saida = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    saida.paste(tela, (0, 0), mascara)
    return saida


if __name__ == "__main__":
    icone(sys.argv[1], sys.argv[3] if len(sys.argv) > 3 else "#8ecbff").save(sys.argv[2])
