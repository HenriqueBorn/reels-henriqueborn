#!/usr/bin/env bash
# uso: ./produzir_caneta.sh previa|final [saida.mp4]     Textos e tempos: config/caneta.json
set -euo pipefail
cd "$(dirname "$0")"; modo=${1:-previa}; t=trabalho/caneta; saida=${2:-$t/$modo.mp4}; mkdir -p $t saida
if [ "$modo" = final ]; then escala=1; amostras=4; else escala=0.5; amostras=1; fi
rm -rf $t/pacote $t/quadros; mkdir -p $t/quadros
npx remotion bundle --out-dir $t/pacote --log=error >/dev/null
npx remotion render $t/pacote Caneta $t/quadros --sequence --image-format=jpeg --jpeg-quality=97 --image-sequence-pattern='[frame].[ext]' --log=error --concurrency=4 --scale=$escala --props="{\"amostras\":$amostras}" >/dev/null
python3 composicao/juntar_amostras.py $t/quadros $amostras "$(node -p 'require("./config/caneta.json").fps')" $t/mudo.mp4
python3 composicao/sonoplastia_caneta.py $t/mudo.mp4 "$saida"
