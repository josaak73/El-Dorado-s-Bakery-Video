#!/usr/bin/env bash
# Covers worker names in the live POS recording (picker tiles, selected name in the field, "Hola, <name>" in the drawer).
# Times are video seconds (marks + 0.25 s calibrated offset). Output: assets/videos/pos-session.mp4 (30 fps CFR).
set -euo pipefail
cd "$(dirname "$0")/.."
F=""
for y0 in 311 427 543; do for x0 in 331 507 683 859; do
  F+="drawbox=x=$((x0+8)):y=$((y0+28)):w=144:h=46:color=white@1:t=fill:enable='between(t,3.0,7.3)',"
done; done
F="${F%,}[a];"
# selected name in the login field. Card left edge measured per frame: 476 -> 328 (9.40) -> 306 (9.50) -> 274 (9.60) -> 272 (9.70)
F+="color=c=white:s=112x24:r=30[b1];[a][b1]overlay=x='516-204*(0.725*between(t,9.39,9.49)+0.833*between(t,9.49,9.59)+0.99*between(t,9.59,9.69)+gte(t,9.69))':y=391:enable='between(t,7.1,16.0)':shortest=1[c];"
# drawer greeting: the drawer is on screen from ~32.55 s to 35.86 s
F+="color=c=0xD8F3FD:s=178x28:r=30[b2];[c][b2]overlay=x=40:y=29:enable='between(t,32.5,35.86)':shortest=1[out]"
ffmpeg -v error -y -i assets/videos/raw/pos-session.mkv -filter_complex "[0:v]$F" -map "[out]" -r 30 -fps_mode cfr -c:v libx264 -preset slow -crf 15 -pix_fmt yuv420p -g 15 -an assets/videos/pos-session.mp4
