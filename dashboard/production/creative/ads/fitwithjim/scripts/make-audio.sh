#!/usr/bin/env bash
# Synthesize the original sound assets (no samples, no licensed music). Usage: make-audio.sh ASSET_ROOT
set -euo pipefail
root="${1:?Usage: make-audio.sh ASSET_ROOT}"
ffmpeg="${MEDIA_FFMPEG:-ffmpeg}"
out="$root/audio"; mkdir -p "$out"
# 120 BPM soft pulse, 5 s (10 beats) so every shot (multiples of 15 frames = 0.5 s) restarts on a beat. About -24 dBFS peak.
"$ffmpeg" -nostdin -v error -y -f lavfi -i "aevalsrc=0.06*exp(-14*mod(t\,0.5))*sin(2*PI*58*t)+0.012*exp(-30*mod(t+0.25\,0.5))*sin(2*PI*880*t)|0.06*exp(-14*mod(t\,0.5))*sin(2*PI*58*t)+0.012*exp(-30*mod(t+0.25\,0.5))*sin(2*PI*880*t):s=48000:d=5" -c:a pcm_s24le "$out/fwj-bed-pulse.wav"
# Soft error tick, 0.3 s
"$ffmpeg" -nostdin -v error -y -f lavfi -i "aevalsrc=0.10*exp(-40*t)*sin(2*PI*1800*t)|0.10*exp(-40*t)*sin(2*PI*1800*t):s=48000:d=0.3" -c:a pcm_s24le "$out/fwj-tick.wav"
# Rising two-note sting, 1.2 s
"$ffmpeg" -nostdin -v error -y -f lavfi -i "aevalsrc=0.10*exp(-3*mod(t\,0.6))*sin(2*PI*(440+220*floor(t/0.6))*t)|0.10*exp(-3*mod(t\,0.6))*sin(2*PI*(440+220*floor(t/0.6))*t):s=48000:d=1.2" -c:a pcm_s24le "$out/fwj-sting.wav"
ls -l "$out"
