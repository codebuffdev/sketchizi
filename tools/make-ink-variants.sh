#!/usr/bin/env bash
# Rebuilds the three background videos in assets/video/ from one source clip.
# Each variant is scaled to 960px wide, tinted, then played forward + reversed
# so the loop has no jump. Audio is stripped. Needs ffmpeg.
#
#   ./tools/make-ink-variants.sh [source.mp4]
#
# To use different footage, pass another clip, or replace the three files in
# assets/video/ directly (keep the file names, or update index.html).

set -euo pipefail
cd "$(dirname "$0")/.."
SRC="${1:-tools/source/mixkit-41999-red-ink.mp4}"
OUT=assets/video

enc() { # $1 = extra filters, $2 = output name
  ffmpeg -v error -y -i "$SRC" \
    -filter_complex "[0:v]scale=960:-2,$1,split[a][b];[b]reverse[r];[a][r]concat=n=2:v=1:a=0,format=yuv420p" \
    -an -c:v libx264 -preset veryfast -crf 30 -movflags +faststart "$OUT/$2.mp4"
}

enc "null"                     ink-red
enc "hflip,hue=h=200:s=0.85"   ink-blue
enc "vflip,hue=h=45:s=0.9"     ink-ochre
ls -lh "$OUT"
