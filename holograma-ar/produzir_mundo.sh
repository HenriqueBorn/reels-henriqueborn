#!/usr/bin/env bash
# uso: ./produzir_mundo.sh video.mov previa|final [saida.mp4]     PULAR_RASTREIO=1 reaproveita a mão já rastreada
set -euo pipefail
video=$(realpath "$1"); modo=${2:-previa}; cd "$(dirname "$0")"; t=trabalho/mundo; saida=${3:-$t/$modo.mp4}; mkdir -p $t saida
[ -f $t/hand.task ] || curl -sfL -o $t/hand.task https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
if [ -z "${PULAR_RASTREIO:-}" ]; then
  rm -rf $t/quadros; mkdir -p $t/quadros
  ffmpeg -v error -i "$video" -map 0:v:0 -fps_mode passthrough -compression_level 1 $t/quadros/%04d.png
  python3 rastreamento/mao3d.py $t/quadros
fi
if [ "$modo" = final ]; then escala=1; fino=true; else escala=0.5; fino=false; fi
npx esbuild src/exportar-estados.ts --bundle --platform=node --format=cjs --outfile=$t/exportar.cjs --log-level=error; node $t/exportar.cjs "$modo"
rm -rf $t/globo $t/pacote; mkdir -p $t/globo
npx remotion bundle --out-dir $t/pacote --log=error >/dev/null
npx remotion render $t/pacote Mundo $t/globo --sequence --image-format=png --image-sequence-pattern='[frame].[ext]' --log=error --concurrency=4 --scale=$escala --props="{\"fino\":$fino}" >/dev/null
python3 composicao/compor_mundo.py "$video" "$saida" --escala $escala
