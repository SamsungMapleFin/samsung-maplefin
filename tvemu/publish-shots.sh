#!/bin/sh
# Copy the emulator screenshots (node tvemu/run.mjs --tests site-shots --site) to the README gallery
# (docs/gallery/<name>.png) and the website (../site/img/shots/<name>.jpg, when the site checkout is there).
#   tvemu/publish-shots.sh [site dir, default ../site]
set -e
APP=$(cd "$(dirname "$0")/.." && pwd)
SITE=${1:-$APP/../site}
S=$APP/tvemu/out/shots
for f in "$S"/*-[0-9][0-9]-*.png; do
  n=$(basename "$f" .png); n=${n#*-[0-9][0-9]-}
  cp "$f" "$APP/docs/gallery/$n.png"
  if [ -d "$SITE/img/shots" ]; then
    python3 -I -c 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2], "JPEG", quality=86, optimize=True, progressive=True)' "$f" "$SITE/img/shots/$n.jpg"
  fi
  echo "$n"
done
