#!/usr/bin/env bash
# Burn spoken-word captions, normalize loudness (two-pass linear loudnorm, gain only), export the platform master.
# Usage: finish.sh ENGINE_VIDEO.mp4 CAPTIONS.ass OUT.mp4
set -euo pipefail
in="${1:?}"; ass="${2:?}"; out="${3:?}"
ffmpeg="${MEDIA_FFMPEG:-ffmpeg}"
tgt="I=-14:TP=-1.5:LRA=11"
stats="$("$ffmpeg" -nostdin -hide_banner -i "$in" -vn -af "loudnorm=$tgt:print_format=json" -f null - 2>&1)"
val(){ printf '%s\n' "$stats" | sed -n "s/.*\"$1\" *: *\"\([-0-9.inf]*\)\".*/\1/p" | tail -1; }
mi="$(val input_i)"; mtp="$(val input_tp)"; mlra="$(val input_lra)"; mth="$(val input_thresh)"; moff="$(val target_offset)"
"$ffmpeg" -nostdin -v error -y -i "$in" -vf "ass=$ass,format=yuv420p" \
  -af "loudnorm=$tgt:measured_I=$mi:measured_TP=$mtp:measured_LRA=$mlra:measured_thresh=$mth:offset=$moff:linear=true,aresample=48000,aformat=channel_layouts=stereo" \
  -r 30 -c:v libx264 -preset slow -crf 18 -profile:v high -c:a aac -b:a 192k -ar 48000 -movflags +faststart "$out"
