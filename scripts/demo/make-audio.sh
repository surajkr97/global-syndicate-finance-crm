#!/usr/bin/env bash
# Generate the demo's IVR sounds (macOS: needs `say` and ffmpeg) into the given folder.
set -euo pipefail
OUT=${1:?audio folder}
mkdir -p "$OUT"
cd "$OUT"
say -v Tara -r 170 -o ivr_prompt.aiff "Welcome to Global Syndicate Finance. For loans, investments and new enquiries, press 1 to talk to our sales team. For help with an existing account, press 2 for customer support."
say -v Tara -r 170 -o connecting.aiff "Connecting you to our sales team."
say -v Tara -r 170 -o connecting_support.aiff "Connecting you to customer support."
ffmpeg -loglevel error -y -f lavfi -i "sine=f=400:d=2,volume=0.35" -f lavfi -i "sine=f=450:d=2,volume=0.35" \
  -filter_complex "[0][1]amix=inputs=2,afade=t=out:st=1.0:d=0.05,apad=pad_dur=1" ring1.wav
ffmpeg -loglevel error -y -i ring1.wav -i ring1.wav -filter_complex "[0][1]concat=n=2:v=0:a=1" ring.wav
ffmpeg -loglevel error -y -f lavfi -i "sine=f=697:d=0.25" -f lavfi -i "sine=f=1209:d=0.25" \
  -filter_complex "[0][1]amix=inputs=2,volume=0.6,apad=pad_dur=0.4" dtmf1.wav
ffmpeg -loglevel error -y -f lavfi -i "sine=f=697:d=0.25" -f lavfi -i "sine=f=1336:d=0.25" \
  -filter_complex "[0][1]amix=inputs=2,volume=0.6,apad=pad_dur=0.4" dtmf2.wav
rm -f ring1.wav
