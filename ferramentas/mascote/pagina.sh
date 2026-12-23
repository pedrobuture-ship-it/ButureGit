#!/bin/sh
# Monta a página de aprovação em um arquivo só:  ferramentas/mascote/pagina.sh saida.html
set -e
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d)
node_modules/.bin/rolldown ferramentas/mascote/pagina.ts --format iife --file "$tmp/pagina.js" >/dev/null
{
  cat <<'HTML'
<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Lêmure do ButureGit</title>
<style>
body{margin:0;background:#1f1f1f;color:#e6e6e6;font:14px "Segoe UI",system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;gap:16px;padding:24px}
canvas{image-rendering:pixelated}
p{margin:0;color:#aaa}
#palco{display:flex;align-items:flex-end;gap:32px}
#grande{width:384px;height:384px;cursor:pointer}
#lateral{width:128px;height:128px}
#grade{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;width:100%;max-width:860px}
button{display:flex;flex-direction:column;align-items:center;background:#292929;color:inherit;border:1px solid #3d3d3d;border-radius:6px;padding:8px;font:inherit;cursor:pointer}
button.ativo{border-color:#4cc2ff}
button canvas{width:128px;height:128px}
button span{color:#aaa;font-size:12px}
</style>
<p>Mexa o mouse. Clique nele para bater (5 vezes deixa tonto) e use o botão direito para dançar.</p>
<div id="palco"><canvas id="grande" width="128" height="128"></canvas><div><canvas id="lateral" width="128" height="128"></canvas><p>tamanho na lateral</p></div></div>
<label>Ritmo da dança: <input id="bpm" type="range" min="70" max="170" value="120"> <span id="valor">120</span> bpm</label>
<div id="grade"></div>
HTML
  printf '<script>const ATLAS="data:image/png;base64,%s";</script>\n<script>\n' "$(base64 -w0 src/lemure/poses.png)"
  cat "$tmp/pagina.js"
  printf '</script></html>\n'
} > "$1"
rm -r "$tmp"
