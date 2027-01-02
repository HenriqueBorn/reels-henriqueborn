#!/usr/bin/env bash
# uso: ./produzir_ciborgue.sh video.mov previa|final [saida.mp4]     PULAR_RASTREIO=1 reaproveita o rastreamento
set -euo pipefail
video=$(realpath "$1"); modo=${2:-previa}; cd "$(dirname "$0")"; t=trabalho/ciborgue; saida=${3:-$t/$modo.mp4}; mkdir -p $t/modelos saida; b=https://storage.googleapis.com/mediapipe-models
baixar() { [ -f $t/modelos/$(basename $1) ] || curl -sfL -o $t/modelos/$(basename $1) $b/$1; }
baixar face_landmarker/face_landmarker/float16/1/face_landmarker.task; baixar pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task; baixar image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite
if [ -z "${PULAR_RASTREIO:-}" ]; then
  rm -rf $t/quadros $t/mascara; mkdir -p $t/quadros
  ffmpeg -v error -i "$video" -map 0:v:0 -fps_mode passthrough -compression_level 1 $t/quadros/%04d.png
  python3 rastreamento/pessoa.py $t/quadros
fi
if [ "$modo" = final ]; then escala=1; amostras=2; else escala=0.5; amostras=1; fi
rm -rf $t/luz $t/corpo $t/densidade $t/pacote; mkdir -p $t/luz $t/corpo $t/densidade
npx remotion bundle --out-dir $t/pacote --log=error >/dev/null
r() { npx remotion render $t/pacote Ciborgue $t/$1 --sequence --image-format=png --image-sequence-pattern='[frame].[ext]' --log=error --concurrency=4 --scale=$2 --props="{\"passe\":\"$1\",\"amostras\":$3}" >/dev/null; }
r densidade 0.5 1; r luz $escala $amostras; r corpo $escala $amostras
python3 composicao/compor_ciborgue.py "$video" "$saida" --escala $escala --amostras $amostras
