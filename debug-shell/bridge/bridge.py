#!/usr/bin/env python3
"""SamsungMapleFin debug bridge: the TV polls /tv/poll (it can't run a server); you send commands via /api/*.

TV side:      GET /tv/poll?state=&pos=&dur=&buf=&err=&hb=   -> JSON list of commands
              GET /tv/event?type=&msg=                      -> logged
Control side: GET /api/play?url=...&start=SEC
              GET /api/pause | /api/resume | /api/toggle | /api/stop | /api/exit
              GET /api/jump?sec=30          GET /api/osd?text=...
              GET /api/eval?code=...        GET /api/status
"""
import datetime
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

PORT = int(os.environ.get("PORT", "8100"))
LOG = os.environ.get("BRIDGE_LOG", os.path.join(os.path.dirname(os.path.abspath(__file__)), "bridge.log"))

# Jellyfin server, only needed for the /x/ passthrough and /jf/ proxy (e.g. JF=http://<jellyfin-host>:8096)
JF = os.environ.get("JF", "http://127.0.0.1:8096")
# access token for /jf/: $JF_TOKEN or the git-ignored file .jellyfin_token next to this script
TOKEN_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".jellyfin_token")


def jf_token():
    return os.environ.get("JF_TOKEN") or open(TOKEN_FILE).read().strip()


PROFILE = {  # override per test via env, e.g. JF_PROFILE=high JF_MAXW=1920
    "profile": os.environ.get("JF_PROFILE", "main"),
    "level": os.environ.get("JF_LEVEL", "40"),
    "maxw": os.environ.get("JF_MAXW", "1280"),
    "bitrate": os.environ.get("JF_BITRATE", "5000000"),
    "copy": os.environ.get("JF_COPY", "false"),
}


def jf_stream_url(item_id, start_sec=0.0):
    q = {"MediaSourceId": item_id, "VideoCodec": "h264", "AudioCodec": "aac", "AudioBitrate": "192000",
         "MaxAudioChannels": "2", "MaxWidth": PROFILE["maxw"], "VideoBitrate": PROFILE["bitrate"],
         "Profile": PROFILE["profile"], "Level": PROFILE["level"], "MaxVideoBitDepth": "8",
         "AllowVideoStreamCopy": PROFILE["copy"], "AllowAudioStreamCopy": "false",
         "DeviceId": "samsungmaplefin-debug", "PlaySessionId": "smf%d" % int(time.time() * 1000), "api_key": jf_token()}
    if start_sec:
        q["StartTimeTicks"] = str(int(start_sec * 10_000_000))
    return "%s/Videos/%s/stream.ts?%s" % (JF, item_id, urllib.parse.urlencode(q))


SPS_START = b"\x00\x00\x01\x67"


def fix_sps(buf):
    """Clear constraint_set4/5 flags in every H.264 SPS. Newer encoders (Jellyfin's GPU path) set
    constraint_set4_flag=1; the 2010 Samsung decoder rejects such streams with render error 2."""
    i = buf.find(SPS_START)
    if i < 0:
        return buf, 0
    b = bytearray(buf)
    n = 0
    while i >= 0:
        j = i + 5  # 00 00 01 67 | profile_idc | constraint byte
        if j < len(b) and b[j] & 0x0C:
            b[j] &= ~0x0C & 0xFF
            n += 1
        i = buf.find(SPS_START, i + 4)
    return bytes(b), n


lock = threading.Lock()
queue = []
status = {"state": "unknown", "last_poll": 0.0}
next_id = [int(time.time()) * 10]


def out(line):
    line = "%s %s" % (datetime.datetime.now().strftime("%H:%M:%S"), line)
    print(line, flush=True)
    with open(LOG, "a") as f:
        f.write(line + "\n")


class H(BaseHTTPRequestHandler):
    def reply(self, body, ctype="text/plain"):
        b = body.encode()
        self.send_response(200)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(b)

    def proxy_jf(self, item_id, q):
        """/jf/<itemId>.ts?start=SEC -> stream Jellyfin's transcode through the bridge (short URL, no token on TV)."""
        url = jf_stream_url(item_id, float(q.get("start", 0) or 0))
        out("proxy start %s (range=%s)" % (item_id, self.headers.get("Range")))
        sent = 0
        fixed = 0
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                self.send_response(200)
                self.send_header("Content-Type", "video/mp2t")
                self.end_headers()
                tail = b""
                while True:
                    b = r.read(188 * 512)
                    if not b:
                        self.wfile.write(tail)
                        break
                    # keep the last few bytes so a start code split across reads is still seen
                    data, n = fix_sps(tail + b)
                    fixed += n
                    tail = data[-8:]
                    self.wfile.write(data[:-8])
                    sent += len(data) - 8
                    if fixed and fixed == n and sent < 2_000_000:
                        out("proxy %s: patched SPS constraint flags" % item_id)
        except Exception as e:  # client closed (stop/seek) or upstream error
            out("proxy end %s after %.1f MB: %s" % (item_id, sent / 1e6, e))
            return
        out("proxy done %s %.1f MB (%d SPS patched)" % (item_id, sent / 1e6, fixed))

    def passthrough(self, method):
        """/x/<path>?<query> -> forwarded verbatim to Jellyfin; logs request + response headers (no patching)."""
        url = JF + self.path[2:]
        hdrs = {k: v for k, v in self.headers.items() if k.lower() in ("range", "user-agent", "accept", "icy-metadata")}
        out("x> %s %s hdrs=%s" % (method, self.path[:120], dict(self.headers)))
        req = urllib.request.Request(url, method=method, headers=hdrs)
        sent = 0
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                self.send_response(r.status)
                rh = {}
                for k, v in r.headers.items():
                    if k.lower() in ("content-type", "content-length", "content-range", "accept-ranges", "last-modified", "etag"):
                        self.send_header(k, v)
                        rh[k] = v
                self.end_headers()
                out("x< %s %s" % (r.status, rh))
                if method == "HEAD":
                    return
                while True:
                    b = r.read(65536)
                    if not b:
                        break
                    self.wfile.write(b)
                    sent += len(b)
        except urllib.error.HTTPError as e:
            out("x< HTTPError %s" % e.code)
            self.send_response(e.code)
            self.end_headers()
            return
        except Exception as e:
            out("x end after %.1f MB: %s" % (sent / 1e6, e))
            return
        out("x done %.1f MB" % (sent / 1e6))

    def do_POST(self):
        n = self.headers.get("Content-Length")
        body = self.rfile.read(int(n)) if n else b""
        out("POST %s hdrs=%s body=%r" % (self.path[:80], dict(self.headers), body[:200]))
        self.reply("ok")

    def do_HEAD(self):
        if self.path.startswith("/x/"):
            return self.passthrough("HEAD")
        self.send_response(200)
        self.send_header("Content-Type", "video/mp2t")
        self.end_headers()
        out("HEAD %s %s" % (self.path, dict(self.headers)))

    def do_GET(self):
        u = urlparse(self.path)
        if u.path.startswith("/x/"):
            return self.passthrough("GET")
        if u.path.startswith("/jf/"):
            q = {k: v[0] for k, v in parse_qs(u.query).items()}
            return self.proxy_jf(u.path[4:].split(".")[0], q)
        q = {k: v[0] for k, v in parse_qs(u.query, keep_blank_values=True).items()}
        p = u.path
        with lock:
            if p == "/tv/poll":
                prev = status.get("state")
                status.update(q)
                status["last_poll"] = time.time()
                if q.get("state") != prev:
                    out("TV state %s -> %s (pos=%s dur=%s err=%s)" % (prev, q.get("state"), q.get("pos"), q.get("dur"), q.get("err")))
                cmds, queue[:] = list(queue), []
                self.reply(json.dumps(cmds), "application/json")
            elif p == "/tv/event":
                out("TV %-7s %s" % (q.get("type", ""), q.get("msg", "")))
                self.reply("ok")
            elif p == "/monitor":
                self.reply(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "monitor.html")).read(), "text/html")
            elif p == "/api/log":
                n = int(q.get("n", "300"))
                lines = open(LOG).read().splitlines()[-n:]
                self.reply(json.dumps(lines), "application/json")
            elif p.startswith("/api/"):
                name = p[5:]
                if name == "status":
                    s = dict(status)
                    s["poll_age_s"] = round(time.time() - s.pop("last_poll"), 1)
                    s["queued"] = len(queue)
                    self.reply(json.dumps(s), "application/json")
                    return
                cmd = {"cmd": name, "id": next_id[0]}
                next_id[0] += 1
                for k in ("url", "text", "code"):
                    if k in q:
                        cmd[k] = q[k]
                for k in ("start", "sec", "ms"):
                    if k in q:
                        cmd[k] = float(q[k])
                queue.append(cmd)
                out("queued %s" % json.dumps(cmd)[:300])
                self.reply("queued %d\n" % cmd["id"])
            else:
                self.reply("?")

    def log_message(self, *a):
        pass


def watchdog():
    warned = False
    while True:
        time.sleep(2)
        with lock:
            age = time.time() - status["last_poll"] if status["last_poll"] else None
        if age is not None and age > 10 and not warned:
            out("!!! TV stopped polling %.0f s ago (app closed or hung)" % age)
            warned = True
        elif age is not None and age < 10:
            warned = False


out("bridge up on :%d" % PORT)
threading.Thread(target=watchdog, daemon=True).start()
ThreadingHTTPServer(("0.0.0.0", PORT), H).serve_forever()
