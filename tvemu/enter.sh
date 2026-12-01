#!/bin/sh
# Run a command inside the emulated TV root (user + mount + pid namespace, chroot, qemu-arm user mode).
#   TVEMU=<prepared dir> tvemu/enter.sh /path/in/guest [args...]
# Env: QEMU_OPTS (extra qemu flags, e.g. "-E VAR=val"), GUEST_CWD, GUEST_PRELOAD, TVEMU_OUT (host dir seen
# as /.out, default $TVEMU/out), TVEMU_STATE (/.state, default $TVEMU/state).
T=$(cd "${TVEMU:?set TVEMU to the dir made by tvemu/prepare.sh}" && pwd)
OUT=${TVEMU_OUT:-$T/out}; STATE=${TVEMU_STATE:-$T/state}
mkdir -p "$OUT" "$STATE"
exec unshare -r -m -p -f --mount-proc sh -c '
set -e
ulimit -c 0
T="$1"; OUT="$2"; STATE="$3"; shift 3
R="$T/root"
mount --bind "$T/fw" "$R/.fw"
mount -o remount,bind,ro "$R/.fw" 2>/dev/null || true
mount --bind /proc "$R/proc"
mount -t tmpfs -o size=64M,mode=1777 none "$R/tmp"
mount -t tmpfs -o size=64M,mode=1777 none "$R/dtv"
mount -t tmpfs -o mode=1777 none "$R/dev/sam"
for d in null zero urandom random tty; do mount --bind /dev/$d "$R/dev/$d"; done
mount --bind "$OUT" "$R/.out"
mount --bind "$T/build" "$R/.emu"
mount --bind "$STATE" "$R/.state"
exec unshare --root="$R" --wd="${GUEST_CWD:-/}" /.host/qemu-arm-static $QEMU_OPTS -E LD_PRELOAD=${GUEST_PRELOAD:-} "$@"
' sh "$T" "$OUT" "$STATE" "$@"
