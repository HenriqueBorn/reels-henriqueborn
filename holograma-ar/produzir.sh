#!/usr/bin/env bash
# uso: ./produzir.sh video.mov previa|final [saida.mp4]     PULAR_RASTREIO=1 reaproveita o rastreamento
set -euo pipefail
video=$(realpath "$1"); modo=${2:-previa}; cd "$(dirname "$0")"; saida=${3:-trabalho/$modo.mp4}; mkdir -p trabalho saida
fps=$(python3 -c "import json;print(json.load(open('config/cena.json'))['fps'])")
if [ -z "${PULAR_RASTREIO:-}" ]; then
  rm -rf trabalho/quadros trabalho/mascara; mkdir -p trabalho/quadros
  ffmpeg -v error -i "$video" -vf "fps=$fps,scale=1080:1920:flags=lanczos" -compression_level 1 trabalho/quadros/%04d.png
  python3 rastreamento/rastrear.py trabalho/quadros
fi
if [ "$modo" = final ]; then escala=1; amostras=4; else escala=0.5; amostras=1; fi
rm -rf trabalho/luz trabalho/densidade trabalho/mesa trabalho/pacote; mkdir -p trabalho/luz trabalho/densidade trabalho/mesa
npx remotion bundle --out-dir trabalho/pacote --log=error >/dev/null
r() { npx remotion render trabalho/pacote Holograma "$1" --sequence --image-format=png --image-sequence-pattern='[frame].[ext]' --log=error --concurrency=4 "${@:2}" >/dev/null; }
r trabalho/densidade --scale=0.5 --props='{"passe":"densidade"}'
r trabalho/luz --scale=$escala --props="{\"amostras\":$amostras}"
r trabalho/mesa --scale=$escala --props="{\"amostras\":$amostras,\"passe\":\"mesa\"}"
python3 composicao/compor.py "$video" "$saida" --escala $escala --amostras $amostras
