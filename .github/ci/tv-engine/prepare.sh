#!/usr/bin/env bash
# Prepare the "TV engine" smoke test: run JavaScript in the TV's own JS engine (libJs.so of the
# 2010 Samsung C-series firmware) under qemu-arm user mode.
#
#   SAMYGO_SECRET=<key> prepare.sh <firmware .exe from Samsung's download center> <outdir>
#
# Only the files needed are extracted (glibc 2.5 + libstdc++ + libJs.so, ~5 MB) into <outdir>/sysroot;
# nothing of the firmware is stored in the repository. jsrun.c (a tiny SpiderMonkey shell that links
# against libJs.so) is cross-compiled with clang + ld.lld against those libraries.
# Result: <outdir>/run-js.sh, same command line as the SpiderMonkey 1.6 shell (-f file, -e code).
set -euo pipefail
FW=$(readlink -f "${1:?firmware .exe}")
OUT=$(mkdir -p "${2:?outdir}" && cd "$2" && pwd)
HERE=$(cd "$(dirname "$0")" && pwd)
: "${SAMYGO_SECRET:?set SAMYGO_SECRET (see decrypt-sec.py)}"
for t in 7z openssl clang ld.lld qemu-arm-static python3; do
  command -v "$t" >/dev/null || { echo "missing tool: $t" >&2; exit 1; }
done

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# the .exe is a RAR self-extracting archive: <FWNAME>/image/{exe,appdata}.img.sec
(cd "$work" && 7z x -y "$FW" '*/image/exe.img.sec' '*/image/appdata.img.sec' >/dev/null)
img=$(dirname "$(ls "$work"/*/image/exe.img.sec)")
name=$(basename "$(dirname "$img")")
for i in exe appdata; do
  python3 -I "$HERE/decrypt-sec.py" "$img/$i.img.sec" "$work/$i.img" "$name"
done

rm -rf "$OUT/sysroot" && mkdir -p "$OUT/sysroot/lib"
L=$OUT/sysroot/lib
7z e -y "$work/exe.img" -o"$L" lib/ld-2.5.90.so lib/libc-2.5.90.so lib/libdl-2.5.90.so lib/libm-2.5.90.so \
  lib/libpthread-2.5.90.so lib/libgcc_s.so.1 lib/libstdc++.so.6.0.9 >/dev/null 2>&1 || true # the FAT image is shorter than its header says: 7z warns, files are fine
7z e -y "$work/appdata.img" -o"$L" InfoLink/lib/libJs.so >/dev/null
for f in ld-2.5.90.so libc-2.5.90.so libdl-2.5.90.so libm-2.5.90.so libpthread-2.5.90.so libgcc_s.so.1 libstdc++.so.6.0.9 libJs.so; do
  [ -s "$L/$f" ] || { echo "not found in the firmware: $f" >&2; exit 1; }
done
ln -sf ld-2.5.90.so "$L/ld-linux.so.3"
ln -sf libc-2.5.90.so "$L/libc.so.6"
ln -sf libdl-2.5.90.so "$L/libdl.so.2"
ln -sf libm-2.5.90.so "$L/libm.so.6"
ln -sf libpthread-2.5.90.so "$L/libpthread.so.0"
ln -sf libstdc++.so.6.0.9 "$L/libstdc++.so.6"

# soft-float ARM EABI, glibc 2.5; no ARM headers needed (mini.h), minimal _start (crt0.S)
clang --target=armv7a-linux-gnueabi -mfloat-abi=soft -marm -O2 -fno-stack-protector -fno-builtin \
  -fno-pic -no-pie -fuse-ld=lld -nostdlib -I"$HERE" -Wno-unused-command-line-argument \
  -o "$OUT/jsrun" "$HERE/crt0.S" "$HERE/jsrun.c" \
  "$L/libpthread-2.5.90.so" "$L/libc-2.5.90.so" "$L/libdl-2.5.90.so" "$L/libgcc_s.so.1" "$L/libJs.so" \
  -Wl,--dynamic-linker=/lib/ld-linux.so.3 -Wl,--hash-style=sysv -Wl,-z,norelro -Wl,--allow-shlib-undefined

cat > "$OUT/run-js.sh" <<'SH'
#!/bin/sh
# JavaScript in the TV's libJs.so under qemu-arm (paths resolve on the host; -L only supplies the TV's libraries)
D=$(cd "$(dirname "$0")" && pwd)
exec qemu-arm-static -L "$D/sysroot" "$D/jsrun" "$@"
SH
chmod +x "$OUT/run-js.sh"
"$OUT/run-js.sh" -e 'print("libJs.so from '"$name"' OK")'
