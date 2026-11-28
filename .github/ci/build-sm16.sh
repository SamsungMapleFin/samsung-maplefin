#!/usr/bin/env bash
# Build the SpiderMonkey 1.6 shell (JavaScript-C 1.6 2006-11-19 = the JS engine generation of the
# 2010 Samsung Maple browser) used by smoke-sm16.mjs.
# Usage: .github/ci/build-sm16.sh <outdir>   -> <outdir>/js
set -euo pipefail
OUT=${1:?outdir}
URL=https://ftp.mozilla.org/pub/js/js-1.60.tar.gz
SHA256=cffbcf6721b897ca1259661f418f3d81c1193702f59a29f0f3232c9b8f24faa3
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
curl -sSfL "$URL" -o "$work/js.tgz"
echo "$SHA256  $work/js.tgz" | sha256sum -c -
tar -xzf "$work/js.tgz" -C "$work"
# 2006 C code: relax the errors modern GCC (14+) raises by default
make -C "$work/js/src" -f Makefile.ref BUILD_OPT=1 \
  XCFLAGS="-std=gnu89 -Wno-implicit-function-declaration -Wno-incompatible-pointer-types -Wno-int-conversion" >/dev/null
mkdir -p "$OUT"
cp "$work"/js/src/Linux_All_OPT.OBJ/js "$OUT/js"
"$OUT/js" -e 'print("sm16 " + version())'
