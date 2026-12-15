#!/bin/sh
# Silent media for manual IINA checks. Each run gets a fresh project directory.
set -eu
CDPATH='' cd -P "$(dirname "$0")/.."
case "$*" in
  ""|--with-video) ;;
  *) echo "Usage: sh tests/make-fixtures.sh [--with-video]" >&2; exit 2 ;;
esac

if command -v ffmpeg >/dev/null 2>&1; then
  format=mp3
elif [ "$#" -gt 0 ]; then
  echo "The optional video regression check requires FFmpeg." >&2
  exit 1
else
  format=wav
  echo "FFmpeg unavailable. Creating WAV audio without artwork." >&2
  export OPENSSL_CONF="$PWD/tests/openssl-test.cnf"
fi

dir=$(mktemp -d "$PWD/tests/fixtures.XXXXXX")
cd "$dir"
export TMPDIR="$PWD"
mkdir Collection
if [ "$format" = mp3 ]; then
  ffmpeg -loglevel error -f lavfi -i anullsrc -t 10 Collection/Plain.mp3
  ffmpeg -loglevel error -i Collection/Plain.mp3 -f lavfi -i color=c=teal:s=256x256:d=0.04 \
    -map 0:a -map 1:v -c:a copy -c:v mjpeg -disposition:v attached_pic Collection/Cover.mp3
  ffmpeg -loglevel error -f lavfi -i anullsrc -t 90 Long.flac
  printf '%s\n' Collection/Plain.mp3 Collection/Cover.mp3 Long.flac > Music.m3u
else
  node <<'JS'
const fs = require("node:fs")
// Mono 8 kHz, 16-bit PCM. Zero-filled samples are silence.
function silence(name, seconds) {
  const size = seconds * 8000 * 2
  const file = Buffer.alloc(44 + size)
  file.write("RIFF", 0)
  file.writeUInt32LE(36 + size, 4)
  file.write("WAVEfmt ", 8)
  file.writeUInt32LE(16, 16)
  file.writeUInt16LE(1, 20)
  file.writeUInt16LE(1, 22)
  file.writeUInt32LE(8000, 24)
  file.writeUInt32LE(16000, 28)
  file.writeUInt16LE(2, 32)
  file.writeUInt16LE(16, 34)
  file.write("data", 36)
  file.writeUInt32LE(size, 40)
  fs.writeFileSync(name, file)
}
silence("Collection/First.wav", 10)
silence("Collection/Second.wav", 10)
silence("Long.wav", 90)
JS
  printf '%s\n' Collection/First.wav Collection/Second.wav Long.wav > Music.m3u
fi
if [ "$#" -gt 0 ]; then
  ffmpeg -loglevel error -f lavfi -i color=c=navy:s=480x270:d=12 -f lavfi -i anullsrc \
    -t 12 -c:v libx264 -c:a aac Video.mp4
  printf '%s\n' Collection/Plain.mp3 Collection/Cover.mp3 Video.mp4 > Mixed.m3u
fi
pwd
