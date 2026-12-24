#!/usr/bin/env python3
"""Pede um desenho do mascote ao Gemini, em um Chromium com o seu login.

    S="uv run --with playwright python -I ferramentas/mascote/gerar.py"
    $S abrir                                   # deixa a janela aberta
    $S pedir pedido.txt saida.png [ref.png …]  # um desenho por vez
"""
import asyncio, base64, os, pathlib, re, sys

PERFIL = pathlib.Path(os.environ.get("GEMINI_PROFILE", pathlib.Path.home() / ".local/share/tartarus-gemini-profile"))
PORTA = 9222
# Só o que o Gemini respondeu: a prévia do anexo também é uma imagem grande.
GRANDES = "[...document.querySelectorAll('model-response img')].filter(i => i.naturalWidth > 300)"


def abrir():
    achados = sorted((pathlib.Path.home() / ".cache/ms-playwright").glob("chromium-*/chrome-linux64/chrome"))
    if not achados:
        sys.exit("Falta o Chromium do Playwright: npx playwright install chromium")
    os.execv(achados[-1], [str(achados[-1]), f"--user-data-dir={PERFIL}", f"--remote-debugging-port={PORTA}", "--no-first-run",
                           "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding",
                           "--window-size=1280,900", "https://gemini.google.com/app"])


async def pedir(pedido, saida, refs):
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        nav = await p.chromium.connect_over_cdp(f"http://127.0.0.1:{PORTA}")
        contexto = nav.contexts[0]
        # NOVA_ABA=1 pede em uma aba à parte, sem atrapalhar um lote que esteja rodando.
        nova = os.environ.get("NOVA_ABA") == "1"
        pg = (None if nova else next((x for x in contexto.pages if "gemini.google.com" in x.url), None)) or await contexto.new_page()
        await pg.bring_to_front()
        await pg.goto("https://gemini.google.com/app")
        if "accounts.google.com" in pg.url or await pg.get_by_role("link", name=re.compile("Fazer login|Sign in")).count():
            sys.exit("SEM LOGIN: entre na sua conta na janela aberta.")
        caixa = pg.locator("[contenteditable='true']").first
        await caixa.wait_for(timeout=30000)
        await pg.wait_for_timeout(1500)
        try:
            if refs:
                await pg.keyboard.press("Escape")
                await pg.get_by_label("Envio e ferramentas").click(force=True)
                await pg.wait_for_timeout(800)
                async with pg.expect_file_chooser() as escolha:
                    await pg.evaluate("document.querySelector('[aria-label^=\"Enviar arquivos\"]').click()")
                await (await escolha.value).set_files(refs)
                await pg.wait_for_timeout(4000)
            await caixa.click(force=True)
            await caixa.fill(pedido)
            await pg.wait_for_timeout(500)
            await pg.keyboard.press("Enter")
            for _ in range(60):
                await pg.wait_for_timeout(4000)
                if await pg.evaluate(f"() => {GRANDES}.length"):
                    break
                texto = await pg.evaluate("document.body.innerText")
                limite = re.search(r"Limite atingido[^\n]*", texto)
                if limite:
                    sys.exit(limite.group(0))
                if re.search(r"hard time fulfilling|não consigo atender|can't generate", texto):
                    raise RuntimeError("o Gemini recusou o pedido")
            else:
                raise RuntimeError("a imagem não apareceu em 4 minutos")
            await pg.wait_for_timeout(5000)
            dados = await pg.evaluate(f"""() => {{
                const im = {GRANDES}.pop(), c = document.createElement('canvas');
                c.width = im.naturalWidth; c.height = im.naturalHeight;
                c.getContext('2d').drawImage(im, 0, 0);
                return c.toDataURL('image/png').split(',')[1];
            }}""")
        except Exception:
            await pg.screenshot(path=f"{saida}.falha.png")
            if nova:
                await pg.close()
            raise
        pathlib.Path(saida).write_bytes(base64.b64decode(dados))
        if nova:
            await pg.close()
        print("OK", saida)


if __name__ == "__main__":
    if sys.argv[1:2] == ["abrir"]:
        abrir()
    elif sys.argv[1:2] == ["pedir"] and len(sys.argv) >= 4:
        asyncio.run(pedir(pathlib.Path(sys.argv[2]).read_text(), sys.argv[3], sys.argv[4:]))
    else:
        sys.exit(__doc__)
