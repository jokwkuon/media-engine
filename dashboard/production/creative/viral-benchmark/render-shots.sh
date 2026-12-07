#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mode=$1
device=$2
shift 2
blender=../v21-tools/blender-4.5.3-linux-x64/blender
scene_root=${MEDIA_BENCHMARK_SCENE_ROOT:-final-scenes}
for shot in "$@"; do
  mkdir -p "render/$mode/$shot"
  /usr/bin/time -f '%e seconds' -o "render/$mode/$shot/time.log" -a \
    "$blender" -b "$scene_root/$shot/scene.blend" -t 6 --python-exit-code 1 \
    --python source/render.py -- "render/$mode/$shot" "$mode" "$device" \
    > "render/$mode/$shot/blender.log" 2>&1
done
