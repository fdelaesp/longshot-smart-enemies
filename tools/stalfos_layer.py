"""Builds the Smart Stalfos layer on YOUR PC from YOUR game dump (no game data ships with this repository).

The Stalfos' behaviour tree lives in the game's shared AI pack, which Longshot's content API cannot copy. This
script copies that pack from your dump, re-points one command of the Stalfos' action tree at a node the tree already
has, and writes the pack as a local RomFS mod for Longshot:

    Provoke (the taunt that leaves it open)  ->  the node of ConsecutiveAttack (its triple attack)

Only that command's root node index changes (2 bytes); nothing is added or re-serialised. Your dump is only read.

    pip install zstandard
    python stalfos_layer.py --dump <your dump's romfs folder> --out <Longshot profile>/mods/SmartStalfos

Then add it in Longshot as a local mod (profile.json: {"id": "local/SmartStalfos", "path": "mods/SmartStalfos",
"on": true}). It replaces the whole shared AI pack: put it below other mods that replace the same pack, or leave it
off. Undo: delete the folder or switch it off.
"""
import argparse
import os
import struct
import sys

import zstandard

PACK = "Pack/AI.Global.Product.111.pack.zs"
TREE = "AI/Enemy_Stalfos.action.root.ainb"
REMAPS = {"Provoke": "ConsecutiveAttack"}  # command -> the command whose node it runs from now on


def sarc_files(p):
    """{name: (sfat entry offset, data start, data end)} of a SARC archive (little-endian)."""
    if p[:4] != b"SARC" or p[6:8] != b"\xff\xfe":
        raise SystemExit("not a little-endian SARC archive")
    hl, data = struct.unpack_from("<H", p, 4)[0], struct.unpack_from("<I", p, 12)[0]
    if p[hl:hl + 4] != b"SFAT":
        raise SystemExit("no SFAT")
    n = struct.unpack_from("<H", p, hl + 6)[0]
    ent = hl + 12
    names = ent + 16 * n + 8
    out = {}
    for i in range(n):
        _h, attr, s, e = struct.unpack_from("<IIII", p, ent + 16 * i)
        no = names + (attr & 0xFFFF) * 4
        out[p[no:p.index(b"\0", no)].decode()] = (ent + 16 * i, data + s, data + e)
    return out


def remap(ainb):
    """Re-points the commands of REMAPS in an AINB file; returns the new bytes."""
    b = bytearray(ainb)
    if b[:4] != b"AIB ":
        raise SystemExit("the Stalfos tree is not an AINB file")
    count, nodes, pool = (struct.unpack_from("<I", b, o)[0] for o in (12, 16, 36))
    if not 0 < count < 4096 or not 0 < nodes < 65536 or not 0x74 + 24 * count <= pool < len(b):
        raise SystemExit("the Stalfos tree's header does not look right: a different game version?")
    cmds = {}
    for i in range(count):
        at = 0x74 + 24 * i
        no = pool + struct.unpack_from("<I", b, at)[0]
        end = b.find(b"\0", no)
        if not pool <= no < len(b) or end < 0:
            raise SystemExit("the Stalfos tree's command %d has a bad name" % i)
        cmds[b[no:end].decode("utf-8", "replace")] = at
    for cmd, to in REMAPS.items():
        if cmd not in cmds or to not in cmds:
            raise SystemExit("the tree has no %s or %s command: a different game version?" % (cmd, to))
        node = struct.unpack_from("<H", b, cmds[to] + 20)[0]
        if node >= nodes:
            raise SystemExit("%s's node %d is past the tree's %d nodes" % (to, node, nodes))
        print("%s: node %d -> %d (%s's)" % (cmd, struct.unpack_from("<H", b, cmds[cmd] + 20)[0], node, to))
        struct.pack_into("<H", b, cmds[cmd] + 20, node)
    return bytes(b)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--dump", required=True, help="your game dump's romfs folder (it has Pack/ and Banc/)")
    a.add_argument("--out", required=True, help="the local mod folder to write (romfs/ goes in it)")
    o = a.parse_args()

    zd = zstandard.ZstdDecompressor().decompress(open(os.path.join(o.dump, "Pack/ZsDic.pack.zs"), "rb").read(),
                                                 max_output_size=1 << 26)
    dicts = {n: zd[s:e] for n, (_, s, e) in sarc_files(zd).items()}
    d = zstandard.ZstdCompressionDict(dicts["pack.zsdic"])
    pack = bytearray(zstandard.ZstdDecompressor(dict_data=d).decompressobj().decompress(
        open(os.path.join(o.dump, PACK), "rb").read()))
    files = sarc_files(pack)
    if TREE not in files:
        raise SystemExit("%s has no %s" % (PACK, TREE))
    _, s, e = files[TREE]
    new = remap(bytes(pack[s:e]))
    # Same size: written in place; every other file of the pack stays byte for byte.
    if len(new) != e - s:
        raise SystemExit("size changed")
    pack[s:e] = new

    dst = os.path.join(o.out, "romfs", PACK)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    out = zstandard.ZstdCompressor(level=9, dict_data=d).compress(bytes(pack))
    tmp = dst + ".tmp"
    with open(tmp, "wb") as f:
        f.write(out)
    os.replace(tmp, dst)  # never a half-written pack in the mod
    print("wrote", dst, len(out), "bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
