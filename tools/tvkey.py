#!/usr/bin/env python3
"""Send keys to a 2010 Samsung TV over the legacy remote protocol (TCP 55000).
usage: tvkey.py [<tv-ip>] KEY_RED [KEY_ENTER ...]   (use 'sleep:N' for pauses)
  The TV address is the first argument or $TV_IP. $MY_IP = this computer's LAN address (shown on the
  TV when it asks, once, whether to allow the new remote: accept it). Common keys: KEY_RED KEY_GREEN
  KEY_YELLOW KEY_BLUE KEY_ENTER KEY_RETURN KEY_UP KEY_DOWN KEY_LEFT KEY_RIGHT KEY_EXIT KEY_0..KEY_9"""
import os, sys, socket, base64, struct, time

APP = b"iphone.iapp.samsung"
TV_APP = b"iphone..iapp.samsung"
# the TV shows this "remote" in its device list; MY_IP should be this machine's LAN address
MY_IP = os.environ.get("MY_IP", "127.0.0.1")
MY_ID, MY_NAME = "maplefin-pc", "MapleFin PC"


def s(b):
    return struct.pack("<H", len(b)) + b


def b64(x):
    return base64.b64encode(x.encode())


def main():
    args = sys.argv[1:]
    if args and not args[0].startswith(("KEY_", "sleep:")):
        tv, keys = args[0], args[1:]
    else:
        tv, keys = os.environ.get("TV_IP", ""), args
    if not tv or not keys:
        sys.exit(__doc__)
    c = socket.create_connection((tv, 55000), timeout=30)
    payload = b"\x64\x00" + s(b64(MY_IP)) + s(b64(MY_ID)) + s(b64(MY_NAME))
    c.sendall(b"\x00" + s(APP) + s(payload))
    resp = c.recv(4096)
    print("auth reply:", resp.hex())
    for k in keys:
        if k.startswith("sleep:"):
            time.sleep(float(k[6:]))
            continue
        p = b"\x00\x00\x00" + s(b64(k))
        c.sendall(b"\x00" + s(TV_APP) + s(p))
        time.sleep(0.4)
        try:
            c.settimeout(1)
            print(k, "->", c.recv(4096).hex())
        except socket.timeout:
            print(k, "-> (no reply)")
    c.close()


main()
