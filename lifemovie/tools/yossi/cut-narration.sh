#!/usr/bin/env bash
# Cut the Gemini TTS screen recordings (voice "Achird") into one file per station: s_0.wav … s_13.wav.
# Usage: cut-narration.sh <rec_5to9.mp4|wav> <rec_1to4> <rec_10to14> <outDir>
# Cut points sit in the pauses (silencedetect -40dB, checked against Whisper word timestamps).
# Loudness matched to the film mix (-15 LUFS), 30/80ms fades.
set -euo pipefail
R1=$1; R2=$2; R3=$3; OUT=$4; mkdir -p "$OUT"
cut(){ ffmpeg -v error -y -i "$2" -vn -ss "$3" -to "$4" -af "afade=t=in:d=0.03,areverse,afade=t=in:d=0.08,areverse,loudnorm=I=-15:TP=-1.5:LRA=11,aresample=44100" -ac 1 "$OUT/s_$1.wav"; }
cut 0 "$R2" 1.80 8.80;  cut 1 "$R2" 9.10 17.40; cut 2 "$R2" 17.55 28.25; cut 3 "$R2" 28.45 36.95
cut 4 "$R1" 1.85 9.15;  cut 5 "$R1" 9.65 16.80; cut 6 "$R1" 17.25 25.55; cut 7 "$R1" 26.00 34.75; cut 8 "$R1" 35.25 41.20
cut 9 "$R3" 1.40 11.45; cut 10 "$R3" 11.80 17.30; cut 11 "$R3" 17.30 25.30; cut 12 "$R3" 25.90 32.20; cut 13 "$R3" 32.85 38.24
