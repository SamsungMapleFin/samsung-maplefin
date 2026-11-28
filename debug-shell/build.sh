#!/bin/sh
# Package the debug shell widget: loader.js + index.html + the current app build (bundled copy).
#
#   DEV_HOST=<dev-server-ip> ./build.sh            (from the repo root: debug-shell/build.sh)
#
# Settings come from the environment or from debug-shell/local.env (git-ignored, sourced if present).
# Environment:
#   DEV_HOST    LAN address of the machine running the web server / bridge (required)
#   DEV_URL     where the hot-load build is served      (default http://$DEV_HOST/dev/)
#   BRIDGE_URL  debug bridge (bridge/bridge.py)         (default http://$DEV_HOST:8100)
#   WIDGET_URL  where the zip will be downloaded from   (default http://$DEV_HOST/Widgets/)
#   APP_DIST    app build to bundle                     (default ../dist-debug: run `npm run build:debug` first)
#   WIDGET_ID   widget id / name on the TV              (default MapleFinDebug)
#   PUBLISH_DIR optional web server root to publish to: zip -> Widgets/, widgetlist.xml -> root,
#               app build -> dev/ (hot-load target)
#   SUDO        command prefix for writing PUBLISH_DIR  (e.g. SUDO=sudo)
#
# Output (git-ignored) in debug-shell/out/:
#   MapleFinDebug_<ver>_Europe_<date>.zip   the widget
#   widgetlist.xml                          for "User Application Synchronization"
# Without PUBLISH_DIR, publish both on your web server yourself (zip under Widgets/, widgetlist.xml
# at the root) and copy the app build (app.js, app.css, img/, i18n/) to the DEV_URL directory.
set -e
cd "$(dirname "$0")"
[ -f local.env ] && . ./local.env
: "${DEV_HOST:?set DEV_HOST to the LAN address of your dev web server}"
DEV_URL=${DEV_URL:-http://$DEV_HOST/dev/}
BRIDGE_URL=${BRIDGE_URL:-http://$DEV_HOST:8100}
WIDGET_URL=${WIDGET_URL:-http://$DEV_HOST/Widgets/}
APP=${APP_DIST:-../dist-debug}
WIDGET_ID=${WIDGET_ID:-MapleFinDebug}
VER=1.0.0
OUT=${WIDGET_ID}_${VER}_Europe_$(date +%Y%m%d).zip

[ -f "$APP/app.js" ] || { echo "no $APP/app.js: build the app first" >&2; exit 1; }
rm -rf out && mkdir -p out/pkg
cp index.html out/pkg/
sed -e "s|@BRIDGE_URL@|$BRIDGE_URL|" -e "s|@DEV_URL@|$DEV_URL|" loader.js > out/pkg/loader.js
sed -e "s|@VER@|$VER|" -e "s|MapleFin Debug|$WIDGET_ID|" config.xml.in > out/pkg/config.xml
cp "$APP/app.js" "$APP/app.css" out/pkg/
cp -r "$APP/img" out/pkg/img
[ -d "$APP/i18n" ] && cp -r "$APP/i18n" out/pkg/i18n
cp -r icon out/pkg/icon
(cd out/pkg && python3 -I -c "
import zipfile, os
with zipfile.ZipFile('../$OUT', 'w', zipfile.ZIP_DEFLATED) as z:
    for r, d, f in os.walk('.'):
        d.sort()
        for n in sorted(f):
            p = os.path.join(r, n); z.write(p, os.path.relpath(p, '.'))
")
SIZE=$(wc -c < out/$OUT | tr -d ' ')
cat > out/widgetlist.xml <<XML
<?xml version="1.0" encoding="UTF-8"?>
<rsp stat="ok">
<list>
<widget id="$WIDGET_ID">
<title>$WIDGET_ID</title>
<compression type="zip" size="$SIZE"/>
<description/>
<download>${WIDGET_URL}$OUT</download>
</widget>
</list>
</rsp>
XML
echo "built out/$OUT ($SIZE bytes) + out/widgetlist.xml"
echo "loader: bridge $BRIDGE_URL, hot-load $DEV_URL"
if [ -n "${PUBLISH_DIR:-}" ]; then
  $SUDO mkdir -p "$PUBLISH_DIR/Widgets" "$PUBLISH_DIR/dev"
  $SUDO cp "out/$OUT" "$PUBLISH_DIR/Widgets/"
  $SUDO cp out/widgetlist.xml "$PUBLISH_DIR/widgetlist.xml"
  $SUDO rm -rf "$PUBLISH_DIR/dev/img" "$PUBLISH_DIR/dev/i18n"
  $SUDO cp -r "$APP/app.js" "$APP/app.css" "$APP/img" "$PUBLISH_DIR/dev/"
  [ -d "$APP/i18n" ] && $SUDO cp -r "$APP/i18n" "$PUBLISH_DIR/dev/"
  echo "published to $PUBLISH_DIR (Widgets/$OUT, widgetlist.xml, dev/)"
fi
