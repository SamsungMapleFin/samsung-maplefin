#!/usr/bin/env python3
"""Dump text files from the TV filesystem through the debug shell / bridge remote console (XHR file://).
usage: tvdump.py OUTDIR /abs/path/on/tv [...]"""
import os, re, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
JC = os.path.join(HERE, "..", "debug-shell", "bridge", "jc.py")

def ev(code):
    r = subprocess.run([sys.executable, "-I", JC, "eval", code], capture_output=True, text=True, timeout=60).stdout
    return r.split("eval: ", 1)[1].rstrip("\n") if "eval: " in r else None

def dump(out, path):
    js = ('(function(){var x=new XMLHttpRequest();x.open("GET","file://localhost%s",false);x.send(null);'
          'window.__dumpBuf=x.responseText||"";return x.status+" "+window.__dumpBuf.length;})()' % path)
    head = ev(js)
    if not head or not head.startswith("200") or head.endswith(" 0"):
        print("skip", path, head); return None
    n = int(head.split()[1]); parts = []
    for off in range(0, n, 1000):
        # escape newlines so the result survives the one-line event log
        p = ev('escape(window.__dumpBuf.substr(%d,1000))' % off)
        parts.append(p)
    import urllib.parse
    text = "".join(urllib.parse.unquote(p) for p in parts)
    dst = os.path.join(out, path.lstrip("/"))
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    open(dst, "w", encoding="latin-1", errors="replace").write(text)
    print("ok", path, len(text)); return text

out = sys.argv[1]
todo = list(sys.argv[2:]); seen = set()
while todo:
    p = todo.pop(0)
    if p in seen: continue
    seen.add(p)
    t = dump(out, p)
    if t and p.endswith((".html", ".js")) and "/manager/" in p:
        base = p.rsplit("/", 1)[0]
        for m in re.findall(r'src=["\']([^"\']+\.(?:js|html))', t):
            if m.startswith("$MANAGER_WIDGET/"): todo.append("/mtd_down/widgets/manager/400010001/" + m[len("$MANAGER_WIDGET/"):])
            elif not m.startswith(("http", "/")): todo.append(base + "/" + m)
