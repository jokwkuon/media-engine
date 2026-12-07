#!/usr/bin/env bash
# Conform Jim's raw files into engine-ready assets. Usage: conform.sh ASSET_ROOT
#   raw camera clips  fwj-raw-*-cam-*.mov, *-ecu-*, *-hesitate-*, *-noisy-cam-*  -> cover-crop to 1080x1920 @30 fps
#   screen recordings fwj-raw-*-screen-*.mp4                                    -> contain at 1600 px tall on forest (UI stays inside TikTok safe zone)
#   voice-over        fwj-raw-07-vo-*.m4a                                       -> wav 48 kHz stereo, loudnorm -16 LUFS, leading/trailing silence trimmed
# Output: ASSET_ROOT/conformed/<basename>.mp4 (or .wav). Every clip gets an AAC track (silent if none) so shot audio policies are uniform.
# Camera audio is never denoised or processed beyond resampling (the noisy-gym take is the proof).
set -euo pipefail
root="${1:?Usage: conform.sh ASSET_ROOT}"
ffmpeg="${MEDIA_FFMPEG:-ffmpeg}"; ffprobe="${MEDIA_FFPROBE:-ffprobe}"
raw="$root/raw"; out="$root/conformed"; mkdir -p "$out"
shopt -s nullglob
has_audio(){ [ -n "$("$ffprobe" -v error -select_streams a -show_entries stream=index -of csv=p=0 "$1")" ]; }
for f in "$raw"/fwj-raw-*.mov "$raw"/fwj-raw-*.mp4; do
  b="$(basename "${f%.*}")"
  case "$b" in
    fwj-raw-00-consent-*) continue ;;
    *-screen-*) vf="scale=1080:1600:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=0x102218,fps=30,format=yuv420p" ;;
    *) vf="scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,format=yuv420p" ;;
  esac
  if has_audio "$f"; then
    "$ffmpeg" -nostdin -v error -y -i "$f" -vf "$vf" -af "aresample=48000,aformat=channel_layouts=stereo" \
      -c:v libx264 -crf 16 -preset slow -c:a aac -b:a 192k -ar 48000 -movflags +faststart "$out/$b.mp4"
  else
    "$ffmpeg" -nostdin -v error -y -i "$f" -f lavfi -i "anullsrc=r=48000:cl=stereo" -shortest -vf "$vf" \
      -c:v libx264 -crf 16 -preset slow -c:a aac -b:a 192k -ar 48000 -movflags +faststart "$out/$b.mp4"
  fi
  echo "conformed $b"
done
for f in "$raw"/fwj-raw-07-vo-*.m4a "$raw"/fwj-raw-07-vo-*.wav; do
  b="$(basename "${f%.*}")"
  "$ffmpeg" -nostdin -v error -y -i "$f" -af "silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=1:stop_threshold=-45dB:stop_duration=0.4,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,aformat=channel_layouts=stereo" -c:a pcm_s24le "$out/$b.wav"
  echo "conformed $b"
done
