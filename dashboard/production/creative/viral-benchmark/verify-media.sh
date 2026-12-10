#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p qa
for file in "$@"; do
  name=$(basename "$file" .mp4)
  ffprobe -v error -count_frames -show_streams -show_format -of json "$file" > "qa/$name.json"
  ffmpeg -hide_banner -v error -xerror -i "$file" -map 0:v -map 0:a -f null - > "qa/$name-decode.log" 2>&1
  ffmpeg -hide_banner -i "$file" \
    -vf 'blackdetect=d=0.067:pix_th=0.08,freezedetect=n=-54dB:d=0.25' \
    -af 'silencedetect=n=-45dB:d=0.20,ebur128=peak=true' \
    -f null - > "qa/$name-qc.log" 2>&1
  ffmpeg -hide_banner -loglevel error -n -i "$file" -vf "fps=2,scale=146:-2,drawtext=text='%{pts\:hms}':x=6:y=6:fontsize=13:fontcolor=white:box=1:boxcolor=black,tile=8x4" \
    -q:v 3 "qa/$name-sheet-%02d.jpg"
  ffmpeg -hide_banner -loglevel error -n -ss 0.38 -i "$file" -frames:v 1 -q:v 2 "qa/$name-thumbnail.jpg"
  mkdir -p "qa/$name-frames"
  ffmpeg -hide_banner -loglevel error -n -i "$file" -map 0:v -vf 'scale=216:-2' -q:v 3 "qa/$name-frames/%05d.jpg"
done
sha256sum "$@" > qa/video-sha256.txt
