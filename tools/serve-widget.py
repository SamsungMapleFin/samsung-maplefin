#!/usr/bin/env python3
"""Serve the SamsungMapleFin widget for the TV's "User Application Synchronization" (first install).

One command, Python 3 standard library only:

    sudo python3 serve-widget.py                  # latest release from GitHub, port 80
    sudo python3 serve-widget.py --version v0.5.24
    sudo python3 serve-widget.py --zip SamsungMapleFin_0.5.24_Europe_20261128.zip
    sudo python3 serve-widget.py --from-jellyfin http://<jellyfin-host>:8096   # app shipped by the server plugin

It serves http://<this computer>/widgetlist.xml and /Widgets/<zip> (the TV only asks port 80, hence
sudo / administrator rights), prints the steps to do on the TV and logs the TV's requests. Stop it with
Ctrl+C once the TV has installed the app.

Docker (host network so the TV reaches port 80 of this machine):
    docker run --rm -it --network host python:3-alpine sh -c \\
      "wget -qO- https://raw.githubusercontent.com/SamsungMapleFin/samsung-maplefin/main/tools/serve-widget.py | python3 - "
"""
import argparse
import http.server
import json
import os
import re
import socket
import sys
import urllib.request

REPO = "SamsungMapleFin/samsung-maplefin"


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "serve-widget", "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def release_zip(tag):
    api = "https://api.github.com/repos/%s/releases/%s" % (REPO, "tags/" + tag if tag else "latest")
    rel = json.loads(fetch(api))
    asset = [a for a in rel["assets"] if a["name"].endswith(".zip")][0]
    print("Downloading %s (%s) ..." % (asset["name"], rel["tag_name"]))
    return asset["name"], fetch(asset["browser_download_url"])


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("192.0.2.1", 9))  # no packet is sent; picks the interface of the default route
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


def main():
    ap = argparse.ArgumentParser(description="Serve the SamsungMapleFin widget for the TV's developer sync.")
    ap.add_argument("--version", help="release tag, e.g. v0.5.24 (default: latest)")
    ap.add_argument("--zip", help="use this local widget zip instead of downloading")
    ap.add_argument("--from-jellyfin", metavar="URL", help="take the app from the SamsungMapleFin server plugin")
    ap.add_argument("--ip", help="address the TV uses to reach this computer (default: detected)")
    ap.add_argument("--port", type=int, default=80, help="port (the TV only uses 80; other ports are for testing)")
    a = ap.parse_args()

    if a.zip:
        name, data = os.path.basename(a.zip), open(a.zip, "rb").read()
    elif a.from_jellyfin:
        base = a.from_jellyfin.rstrip("/") + "/SamsungMapleFin/App/"
        ver = json.loads(fetch(base + "manifest.json")).get("version", "0")
        name, data = "SamsungMapleFin_%s_Europe_00000000.zip" % ver, fetch(base + "widget.zip")
    else:
        name, data = release_zip(a.version)
    if not re.match(r"^[\w.-]+\.zip$", name):
        sys.exit("unexpected zip name: %r" % name)

    ip = a.ip or lan_ip()
    host = ip if a.port == 80 else "%s:%d" % (ip, a.port)
    widgetlist = (
        '<?xml version="1.0" encoding="UTF-8"?>\n<rsp stat="ok">\n<list>\n<widget id="SamsungMapleFin">\n'
        "<title>SamsungMapleFin</title>\n"
        '<compression type="zip" size="%d"/>\n<description/>\n'
        "<download>http://%s/Widgets/%s</download>\n</widget>\n</list>\n</rsp>\n" % (len(data), host, name)
    ).encode()
    files = {"/widgetlist.xml": (widgetlist, "application/xml"), "/Widgets/" + name: (data, "application/zip")}

    class Handler(http.server.BaseHTTPRequestHandler):
        def send(self, head):
            body, ctype = files.get(self.path.split("?")[0], (None, None))
            if body is None:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if not head:
                self.wfile.write(body)
            if self.path.startswith("/Widgets/") and not head:
                print("  -> the TV downloaded the app. When it shows SamsungMapleFin in the list, press Ctrl+C.")

        def do_GET(self):
            self.send(False)

        def do_HEAD(self):
            self.send(True)

        def log_message(self, fmt, *args):
            print("  %s %s" % (self.client_address[0], fmt % args))

    try:
        srv = http.server.ThreadingHTTPServer(("0.0.0.0", a.port), Handler)
    except PermissionError:
        sys.exit("Port %d needs administrator rights: run with sudo (Linux/macOS) or as administrator (Windows)." % a.port)
    except OSError as e:
        sys.exit("Cannot listen on port %d: %s (is another web server running?)" % (a.port, e))

    print("""
Serving %s (%d bytes) at http://%s/widgetlist.xml

On the TV:
  1. Press Internet@TV, then the red (A) button to log in
     (no red button: python3 tvkey.py <tv-ip> KEY_RED, see the README).
  2. No "develop" account yet? Create Account -> user name develop, a PIN of your choice.
     Otherwise just log in as develop.
  3. Settings -> Developer -> IP Address setup: %s
  4. Settings -> Developer -> Synchronize user applications.
  5. Start SamsungMapleFin from the widget list.

Waiting for the TV ... (Ctrl+C to stop)
""" % (name, len(data), host, ip))
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
