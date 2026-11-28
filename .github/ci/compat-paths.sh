#!/usr/bin/env bash
# CI helper: provide the SpiderMonkey 1.6 shell + stubs and the widget icons to the build scripts.
#
# The build scripts read SM16_JS / SM16_STUBS / WIDGET_ICONS when they support them (exported to
# $GITHUB_ENV below). Older versions of smoke-sm16.mjs / package-widget.mjs use fixed developer-machine
# paths instead; for those the same files are linked to the paths named in the scripts, so CI works
# with both.
# Usage: .github/ci/compat-paths.sh <dir containing js> [<tv-engine dir containing run-js.sh>]
set -euo pipefail
SM16_DIR=$(cd "${1:?sm16 dir}" && pwd)
TV_DIR=${2:+$(cd "$2" && pwd)}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
cp "$ROOT/.github/ci/sm16-stubs.js" "$SM16_DIR/stubs.js"
{
  echo "SM16_JS=$SM16_DIR/js"
  echo "SM16_STUBS=$SM16_DIR/stubs.js"
  echo "WIDGET_ICONS=$ROOT/debug-shell/icon"
  [ -z "$TV_DIR" ] || echo "TV_RUNJS=$TV_DIR/run-js.sh"
} >> "${GITHUB_ENV:-/dev/null}"

link() { # <target> <absolute path wanted by a script>
  [ -n "$2" ] || return 0
  case "$2" in /*) ;; *) return 0 ;; esac
  [ -e "$2" ] && return 0
  sudo mkdir -p "$(dirname "$2")"
  sudo ln -sfn "$1" "$2"
  echo "linked $2 -> $1"
}
lit() { # first single-quoted absolute path assigned to `const <name> =` in <file>
  sed -n "s/^const $2 = '\(\/[^']*\)'.*/\1/p" "$ROOT/$1" 2>/dev/null | head -1
}
link "$SM16_DIR/js" "$(lit smoke-sm16.mjs JS)"
link "$SM16_DIR/stubs.js" "$(lit smoke-sm16.mjs STUBS)"
link "$ROOT/debug-shell/icon" "$(lit package-widget.mjs ICONS)"
[ -z "$TV_DIR" ] || link "$TV_DIR/run-js.sh" "$(lit smoke-sm16.mjs RUNJS)"
