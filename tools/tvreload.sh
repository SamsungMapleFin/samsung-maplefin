#!/bin/sh
# Safe hot-reload of the app on the TV: release ImageViewer + Player BEFORE location.reload()
# (reloading while they hold the video plane resets the whole TV), then load dev app + boot.
# Usage: tools/tvreload.sh <expected-version>
B=${BRIDGE:-http://127.0.0.1:8100}
LOG=${BRIDGE_LOG:-$(dirname "$0")/../debug-shell/bridge/bridge.log}
VER=$1
CODE='(function(){var r=[];try{if(window.SamsungMapleFin&&SamsungMapleFin.shutdown){r.push(SamsungMapleFin.shutdown());}}catch(e){r.push("sd "+e);}try{var iv=document.getElementById("pluginImageViewer");if(iv){iv.Stop();iv.ClearScreen();r.push("iv stopped");}}catch(e){r.push("iv "+e);}try{var p=document.getElementById("pluginPlayer");if(p){p.Stop();r.push("player stopped");}}catch(e){r.push("pl "+e);}setTimeout(function(){location.reload();},2500);return r.join(", ");})()'
curl -s "$B/api/eval?code=$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1]))' "$CODE")" >/dev/null
for i in $(seq 1 50); do tail -4 $LOG | grep -q "L.info  dev mode" && break; sleep 1; done
sleep 2
curl -s "$B/api/load?url=dev" >/dev/null
for i in $(seq 1 30); do tail -6 $LOG | grep -q "loaded app $VER" && break; sleep 1; done
curl -s "$B/api/boot" >/dev/null
sleep 4
grep -E "TV (L.result|L.crumb loaded|L.start|start )" $LOG | tail -4 | cut -c1-200
