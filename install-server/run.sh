#!/bin/sh
# SamsungMapleFin public install server: serves the latest release widget over plain HTTP for the
# TV's "User Application Synchronization" (http://<IP>/widgetlist.xml, port 80, Host = the IP).
# Refreshes from GitHub releases every $REFRESH s (default 30 min).
set -u
PUBLIC_IP="${PUBLIC_IP:?set PUBLIC_IP to the address the TV will use (this host's IP)}"
REFRESH="${REFRESH:-1800}"
REPO="${REPO:-SamsungMapleFin/samsung-maplefin}"
SRV=/srv
update() {
  rel=$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest") || return 1
  url=$(echo "$rel" | jq -r '.assets[] | select(.name|test("^SamsungMapleFin_.*\\.zip$")) | .browser_download_url' | head -1)
  name=$(basename "$url")
  [ -n "$url" ] || return 1
  if [ ! -f "$SRV/Widgets/$name" ]; then
    mkdir -p "$SRV/Widgets"
    curl -fsSL -o "$SRV/Widgets/.$name.tmp" "$url" && mv "$SRV/Widgets/.$name.tmp" "$SRV/Widgets/$name" || return 1
  fi
  size=$(wc -c < "$SRV/Widgets/$name" | tr -d ' ')
  cat > "$SRV/.widgetlist.tmp" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<rsp stat="ok">
<list>
<widget id="SamsungMapleFin">
<title>SamsungMapleFin</title>
<compression type="zip" size="$size"/>
<description/>
<download>http://$PUBLIC_IP/Widgets/$name</download>
</widget>
</list>
</rsp>
XML
  mv "$SRV/.widgetlist.tmp" "$SRV/widgetlist.xml"
  # keep only the current zip
  for f in "$SRV"/Widgets/SamsungMapleFin_*.zip; do [ "$f" = "$SRV/Widgets/$name" ] || rm -f "$f"; done
  printf 'SamsungMapleFin install server\n\nOn a 2010 Samsung TV: Internet@TV -> log in as "develop" -> Settings -> Developer ->\nIP Address setup: %s -> User Application Synchronization.\n\nCurrent widget: %s\nhttps://samsungmaplefin.github.io/\n' "$PUBLIC_IP" "$name" > "$SRV/index.txt"
  echo "$(date -u +%FT%TZ) serving $name ($size bytes)"
}
update
( while sleep "$REFRESH"; do update; done ) &
exec httpd -f -p 80 -h "$SRV" -c /etc/httpd.conf
