#!/usr/bin/env python3
"""Decrypt a Samsung C-series (T-VAL*) firmware image <name>.img.sec -> <name>.img
(OpenSSL "Salted__" AES-128-CBC, then XOR with the firmware name), as done by the SamyGO patcher.

usage: SAMYGO_SECRET=<key> decrypt-sec.py <in.sec> <out.img> <firmware name, e.g. T-VALDEUC>

The key is not part of this repository: it is the C-series AES secret from the public SamyGO
firmware patcher (samygo_patcher.py, `secret` used for T-VAL* firmware)."""
import hashlib
import os
import subprocess
import sys


def main():
    src, dst, name = sys.argv[1:4]
    secret = os.environ.get("SAMYGO_SECRET", "").encode()
    if not secret:
        sys.exit("SAMYGO_SECRET is not set")
    d = open(src, "rb").read()
    if d[:8] != b"Salted__":
        sys.exit("%s: not an OpenSSL salted file" % src)
    siglen = int(d[-4:-1])
    n = len(d) - 4 - siglen - 16
    salt = d[8:16]
    sh = hashlib.sha1(secret).hexdigest().encode()
    key = hashlib.md5(sh + salt).digest()
    iv = hashlib.md5(key + sh + salt).digest()
    p = subprocess.run(["openssl", "enc", "-d", "-aes-128-cbc", "-nopad", "-K", key.hex(), "-iv", iv.hex()],
                       input=d[16:16 + n], capture_output=True, check=True).stdout
    p = p[:-p[-1]]
    k = name.encode()
    rep = (k * (len(p) // len(k) + 1))[:len(p)]
    out = (int.from_bytes(p, "big") ^ int.from_bytes(rep, "big")).to_bytes(len(p), "big")
    open(dst, "wb").write(out)


main()
