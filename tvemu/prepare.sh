#!/usr/bin/env bash
# Prepare the "TV render" emulator: the TV's own exeDSP + Maple 5.1 browser (2010 Samsung C-series
# firmware) under qemu-arm user mode, booted straight into the browser (TV boot skipped, see
# src/appmode.h), with the OSD written to PNG frames. Used by tvemu/run.mjs (npm run test:tv).
#
#   SAMYGO_SECRET=<key> tvemu/prepare.sh <firmware .exe from Samsung's download center> <outdir>
#
# Supported firmware: T-VALDEUC 3018.1 (LE37C650; the patch addresses in src/appmode.h are for its
# exeDSP). Nothing of the firmware goes into the repository: <outdir> gets
#   fw/{rootfs,exe,appdata}  the decrypted, unpacked images
#   root/                    the guest root: rootfs + /mtd_exe, /mtd_appdata link farms into /.fw,
#                            the RFS text "symlinks" as real links, Liberation/DejaVu fonts as the TV
#                            fonts (mtd_rocommon is not part of the firmware upgrade), qemu-arm-static
#   build/hwshim.so          the LD_PRELOAD hardware fake + app mode (src/), cross-built with clang + lld
# Tools: 7z, unsquashfs, openssl, clang, ld.lld, qemu-arm-static, python3; fonts-liberation, fonts-dejavu-core.
set -euo pipefail
FWEXE=$(readlink -f "${1:?firmware .exe}")
OUT=$(mkdir -p "${2:?outdir}" && cd "$2" && pwd)
HERE=$(cd "$(dirname "$0")" && pwd)
DECRYPT=$HERE/../.github/ci/tv-engine/decrypt-sec.py
: "${SAMYGO_SECRET:?set SAMYGO_SECRET (see .github/ci/tv-engine/decrypt-sec.py)}"
for t in 7z unsquashfs openssl clang ld.lld qemu-arm-static python3; do
  command -v "$t" >/dev/null || { echo "missing tool: $t" >&2; exit 1; }
done
font() { # first existing file of the candidates
  for f in "$@"; do [ -f "$f" ] && { echo "$f"; return; }; done
  for f in "$@"; do n=$(basename "$f"); g=$(find /usr/share/fonts /nix/store -name "$n" 2>/dev/null | head -1); [ -n "$g" ] && { echo "$g"; return; }; done
  echo "font not found: $*" >&2; return 1
}
LIB=/usr/share/fonts/truetype/liberation
SANS=$(font $LIB/LiberationSans-Regular.ttf)
BOLD=$(font $LIB/LiberationSans-Bold.ttf)
# (Ubuntu 24.04's fonts-liberation has no Narrow; the app only uses Arial: plain Sans is fine for arialN)
NARROW=$(font $LIB/LiberationSansNarrow-Regular.ttf 2>/dev/null || echo "$SANS")
MONO=$(font $LIB/LiberationMono-Regular.ttf)
SERIF=$(font $LIB/LiberationSerif-Regular.ttf)
DEJAVU=$(font /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf)

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# the .exe is a RAR self-extracting archive: <FWNAME>/image/{rootfs,exe,appdata}.img.sec
(cd "$work" && 7z x -y "$FWEXE" '*/image/rootfs.img.sec' '*/image/exe.img.sec' '*/image/appdata.img.sec' >/dev/null)
img=$(dirname "$(ls "$work"/*/image/exe.img.sec)")
name=$(basename "$(dirname "$img")")
for i in rootfs exe appdata; do python3 -I "$DECRYPT" "$img/$i.img.sec" "$work/$i.img" "$name"; done

# ---- firmware trees ----
FW=$OUT/fw
rm -rf "$FW" && mkdir -p "$FW"
# squashfs 3.0 (device nodes cannot be created without root: unsquashfs reports them and goes on)
unsquashfs -no-progress -d "$FW/rootfs" "$work/rootfs.img" >/dev/null 2>&1 || [ -d "$FW/rootfs/lib" ]
unsquashfs -no-progress -d "$FW/appdata" "$work/appdata.img" >/dev/null 2>&1 || [ -d "$FW/appdata/InfoLink" ]
# exe: FAT ("libFAT"); the image is shorter than its header says: 7z warns, the files are fine
mkdir -p "$FW/exe" && (7z x -y "$work/exe.img" -o"$FW/exe" >/dev/null 2>&1 || true)
for f in rootfs/lib exe/exeDSP exe/lib/libc-2.5.90.so appdata/InfoLink/lib/libCore.so; do
  [ -e "$FW/$f" ] || { echo "not found in the firmware: $f" >&2; exit 1; }
done

# ---- guest root ----
R=$OUT/root
rm -rf "$R" && cp -a "$FW/rootfs" "$R"
chmod -R u+w "$R"
for d in .fw .emu .out .state .host .hostfs tmp dtv dev/sam dev/pts mtd_rwarea mtd_rwcommon mtd_contents mtd_rocommon/Font; do mkdir -p "$R/$d"; done
for d in null zero urandom random tty; do rm -rf "${R:?}/dev/$d"; : > "$R/dev/$d"; done
# /mtd_exe and /mtd_appdata: one link per entry into the read-only firmware trees (bind-mounted at /.fw)
mkdir -p "$R/mtd_exe" "$R/mtd_appdata"
for p in "$FW"/exe/* "$FW"/exe/.[!.]*; do
  [ -e "$p" ] || continue
  n=$(basename "$p")
  rm -rf "${R:?}/mtd_exe/$n" # the rootfs has its own mtd_exe/{Java,lib} placeholders
  # RFS keeps symlinks as tiny text files holding the target path ("../mtd_appdata/InfoLink")
  if [ -f "$p" ] && [ "$(stat -c%s "$p")" -lt 64 ] && head -c 64 "$p" | grep -qE '^(/|\.\./)[A-Za-z0-9_./-]+$'; then
    ln -sfn "$(cat "$p")" "$R/mtd_exe/$n"
  else
    ln -sfn "/.fw/exe/$n" "$R/mtd_exe/$n"
  fi
done
rm -f "$R/mtd_exe/exeDSP" && cp "$FW/exe/exeDSP" "$R/mtd_exe/exeDSP" && chmod +x "$R/mtd_exe/exeDSP"
for p in "$FW"/appdata/*; do rm -rf "${R:?}/mtd_appdata/$(basename "$p")"; ln -sfn "/.fw/appdata/$(basename "$p")" "$R/mtd_appdata/$(basename "$p")"; done
rm -rf "$R/mtd_appdata/Font" && ln -sfn /mtd_rocommon/Font "$R/mtd_appdata/Font"
# the TV fonts (fontlist.info names) -> open metric-compatible stand-ins
F=$R/mtd_rocommon/Font
for n in arial shadow_ko shadow shadow_s_cn comic verdana SECPL_033; do cp "$SANS" "$F/$n.ttf"; done
mv "$F/SECPL_033.ttf" "$F/SECPL_033.TTF"
cp "$BOLD" "$F/ariblk.ttf"; cp "$BOLD" "$F/SECPB_033.TTF"; cp "$NARROW" "$F/arialN.ttf"
cp "$MONO" "$F/cour.ttf"; cp "$MONO" "$F/lucon.ttf"; cp "$SERIF" "$F/times.ttf"; cp "$SERIF" "$F/garamond.ttf"
cp "$DEJAVU" "$F/wingdings.ttf"
cp "$(command -v qemu-arm-static)" "$R/.host/qemu-arm-static"

# ---- hwshim.so (+ app mode) ----
mkdir -p "$OUT/build"
L=$FW/exe/lib
clang --target=armv7a-linux-gnueabi -mfloat-abi=soft -marm -O2 -fno-stack-protector -fno-builtin -fPIC \
  -I"$HERE/src" -fuse-ld=lld -nostdlib -Wno-unused-command-line-argument -shared -o "$OUT/build/hwshim.so" "$HERE/src/hwshim.c" \
  "$L/libpthread-2.5.90.so" "$L/libc-2.5.90.so" "$L/libdl-2.5.90.so" "$L/libgcc_s.so.1" \
  -Wl,--dynamic-linker=/lib/ld-linux.so.3 -Wl,--hash-style=sysv -Wl,-z,norelro
echo "$name" > "$OUT/FIRMWARE"
echo "tv emulator ready in $OUT ($name)"
