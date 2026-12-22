#!/usr/bin/env bash
set -euo pipefail

incoming_dir="${1:-assets/incoming}"
output_dir="${2:-public/assets}"

mkdir -p "$output_dir"
shopt -s nullglob
for input in "$incoming_dir"/*.{mp4,mov,mkv}; do
  base="$(basename "$input")"
  stem="${base%.*}"
  ffmpeg -y -i "$input" \
    -vf "scale='min(1280,iw)':-2" \
    -c:v libx264 -preset veryfast -pix_fmt yuv420p -movflags +faststart \
    -c:a aac -b:a 128k \
    "$output_dir/${stem}-720p-h264.mp4"
  ffmpeg -y -i "$input" \
    -vf "scale='min(1280,iw)':-2" \
    -c:v libvpx-vp9 -deadline good -b:v 0 -crf 32 \
    -c:a libopus \
    "$output_dir/${stem}-720p-vp9.webm"
done
