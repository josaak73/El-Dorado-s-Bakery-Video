#!/usr/bin/env bash
# Cuts the continuous recordings into the planes used by compositions/e-demo.html (1x speed; playback rate is set in the HTML).
set -euo pipefail
cd "$(dirname "$0")/.."
cut() { # name src start dur [pad]   pad = seconds of last-frame hold appended (outgoing planes stay visible during transitions)
  local vf="fps=30"; [ -n "${5:-}" ] && vf="fps=30,tpad=stop_mode=clone:stop_duration=$5"
  ffmpeg -v error -y -ss "$3" -t "$4" -i "$2" -vf "$vf" -c:v libx264 -preset slow -crf 17 -pix_fmt yuv420p -g 15 -r 30 -an "assets/videos/seg/$1.mp4"
}
W=assets/videos/demo-session.mp4
P=assets/videos/pos-session.mp4
cut w1  $W  3.0  6.6 0.6
cut w2  $W 15.9 11.1 0.9
cut w3a $W 31.5  3.3
cut w3b $W 39.3  6.7
cut w3c $W 49.9  2.8 1.0
cut w4a $W 56.3  4.9
cut w4b $W 61.2  8.75 0.9
cut w5a $W 75.0  6.0
cut w5b $W 81.7  2.5 0.5
cut w6  $W 87.9  6.7 1.0
cut p1  $P  1.8 14.3
cut p2  $P 16.1 15.9
cut p3  $P 32.0 17.0 1.0
