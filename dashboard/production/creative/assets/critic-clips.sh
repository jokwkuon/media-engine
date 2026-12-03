#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 4 ]]; then
  echo 'Usage: critic-clips.sh ASSET_ROOT CAMINANDES.mp4 EARLY_FORMLAB.mp4 WALK_NATIVE.mp4' >&2
  exit 2
fi
vault=$(realpath "$1")
caminandes=$(realpath "$2")
formlab=$(realpath "$3")
walk=$(realpath "$4")
clips="$vault/critic-clips"
ffmpeg=$(command -v "${MEDIA_FFMPEG:-ffmpeg}")
mkdir -p "$clips"
cd "$clips"
cat > obstruction.ass <<'EOF'
[Script Info]
ScriptType: v4.00+
PlayResX: 640
PlayResY: 360
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,DejaVu Sans,120,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,1,0,5,0,0,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,0:00:03.10,Default,,0,0,0,,{\pos(100,185)}EXAMPLE
EOF
"$ffmpeg" -nostdin -y -v error -ss 31 -protocol_whitelist file,pipe -i "$caminandes" -t 3 -an clean-caminandes.mp4
"$ffmpeg" -nostdin -y -v error -ss 31 -protocol_whitelist file,pipe -i "$caminandes" -t 3 -an \
  -vf 'crop=iw:ih/3:0:0,scale=640:360,ass=obstruction.ass' bad-caminandes.mp4
"$ffmpeg" -nostdin -y -v error -protocol_whitelist file,pipe -i "$formlab" -t 3 -an early-formlab.mp4
"$ffmpeg" -nostdin -y -v error -stream_loop 3 -protocol_whitelist file,pipe -i "$walk" \
  -vf 'setpts=PTS*1.5' -an interrupted-walk.mp4
