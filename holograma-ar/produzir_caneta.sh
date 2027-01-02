#!/usr/bin/env bash
# uso: ./produzir_caneta.sh [saida.mp4]     Textos e tempos: config/caneta.json
# Render físico no Blender (cerca de 2 h em 4 núcleos). Retoma de onde parou; apague public/caneta para refazer.
# BLENDER_PY = Python com bpy, numpy e pillow (uv venv --python 3.13 x && uv pip install --python x bpy==5.3.1 pillow)
set -euo pipefail
cd "$(dirname "$0")"; t=trabalho/caneta; saida=${1:-saida/caneta_bic_montblanc.mp4}; PY=${BLENDER_PY:-python3}; mkdir -p $t/texturas public/caneta saida
npx esbuild src/exportar-caneta.tsx --bundle --platform=node --format=cjs --jsx=automatic --outfile=$t/exportar.cjs --log-level=error; node $t/exportar.cjs
[ -f $t/texturas/papel_cor.png ] || python3 blender/texturas.py $t/texturas
for m in papel noite; do "$PY" -W ignore blender/caneta.py $m public/caneta/$m 0 503 "${AMOSTRAS:-32}" "${ESCALA:-67}"; done
rm -rf $t/pacote $t/quadros; mkdir -p $t/quadros
npx remotion bundle --out-dir $t/pacote --log=error >/dev/null
npx remotion render $t/pacote Caneta $t/quadros --sequence --image-format=jpeg --jpeg-quality=97 --image-sequence-pattern='[frame].[ext]' --log=error --concurrency=4 >/dev/null
python3 testes/conferir_caneta.py
# grão de filme leve: une a imagem e evita faixas no escuro
ffmpeg -v error -y -framerate 30 -start_number 0 -i $t/quadros/%03d.jpeg -vf "noise=alls=5:allf=t,scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p" -c:v libx264 -preset slow -crf 16 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart $t/mudo.mp4
python3 composicao/sonoplastia_caneta.py $t/mudo.mp4 "$saida"
