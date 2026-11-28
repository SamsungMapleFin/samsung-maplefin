#!/usr/bin/env python3
"""SamsungMapleFin debug/control CLI (talks to bridge.py; set BRIDGE / TV_IP in the environment).

  jc.py status                 TV state as reported by the app (state, position, buffer, error, heartbeat)
  jc.py play URL [START_SEC]   play a stream
  jc.py pause|resume|toggle|stop|exit
  jc.py jump SEC               +/- seconds
  jc.py osd TEXT               show text on the TV
  jc.py eval 'JS'              run JS inside the app, print the result (full debug)
  jc.py dom [ID]               outerHTML of an element (default: body)
  jc.py player                 player plugin details (duration, bitrates, version)
  jc.py key KEY_X [KEY_Y ...]  press remote keys over the network (port 55000)
  jc.py log [N]                last N bridge log lines
"""
import json
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request

BRIDGE = os.environ.get("BRIDGE", "http://127.0.0.1:8100")
TV = os.environ.get("TV_IP", "")  # TV address for `jc.py key`
HERE = os.path.dirname(os.path.abspath(__file__))
LOG = os.environ.get("BRIDGE_LOG", os.path.join(HERE, "bridge.log"))


def api(name, **params):
    q = urllib.parse.urlencode(params)
    with urllib.request.urlopen("%s/api/%s%s" % (BRIDGE, name, "?" + q if q else ""), timeout=5) as r:
        return r.read().decode()


def wait_result(qid, timeout=10):
    """Results come back as 'result' events in the bridge log: '<id> <cmd>: <value>'."""
    end = time.time() + timeout
    while time.time() < end:
        for line in reversed(open(LOG).read().splitlines()[-200:]):
            marker = "TV result  %s " % qid
            if marker in line:
                return line.split(marker, 1)[1]
        time.sleep(0.3)
    return "(no answer in %d s; status: %s)" % (timeout, api("status"))


def run_eval(code):
    r = api("eval", code=code)
    return wait_result(r.split()[1])


def main():
    a = sys.argv[1:]
    if not a:
        print(__doc__)
        return
    c = a[0]
    if c == "status":
        print(json.dumps(json.loads(api("status")), indent=1))
    elif c == "play":
        print(api("play", url=a[1], **({"start": a[2]} if len(a) > 2 else {})))
    elif c in ("pause", "resume", "toggle", "stop", "exit"):
        print(api(c))
    elif c == "jump":
        print(api("jump", sec=a[1]))
    elif c == "osd":
        print(api("osd", text=" ".join(a[1:])))
    elif c == "eval":
        print(run_eval(" ".join(a[1:])))
    elif c == "dom":
        el = "document.getElementById('%s')" % a[1] if len(a) > 1 else "document.body"
        print(run_eval("%s.innerHTML.substring(0, 2500)" % el))
    elif c == "player":
        print(run_eval("'dur=' + App.player.GetDuration() + ' bitrates=' + App.player.GetAvailableBitrates()"
                       " + ' ver=' + App.player.GetPlayerVersion() + ' state=' + App.state + ' url=' + App.url"))
    elif c == "key":
        subprocess.run([sys.executable, "-I", os.path.join(HERE, "..", "..", "tools", "tvkey.py"), TV] + a[1:])
    elif c == "log":
        n = int(a[1]) if len(a) > 1 else 30
        print("\n".join(open(LOG).read().splitlines()[-n:]))
    else:
        print(__doc__)


main()
