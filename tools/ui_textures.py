"""Smart Enemies: the game's own menu pictures for the Quest Log page, made from the player's own dump.

Reads UI/Layout2Archive/<archive>.Product.100.Nin_Ounce_NVN2.bntx.zs from a romfs dump, undoes the Switch's
block-linear tiling, decodes BC1-BC7 / RGBA8 and writes PNGs into the mod's tex/ folder. Nothing it writes is
part of the mod's repository: the pictures are Nintendo's and stay on the player's PC.

    py -3 tools/ui_textures.py <romfs>                 # the pictures the mod uses, into tex/
    py -3 tools/ui_textures.py <romfs> --all <folder>  # every picture of the archives, to browse

Needs: pip install zstandard texture2ddecoder pillow numpy
"""
import io
import json
import re
import os
import struct
import sys

import numpy as np
import texture2ddecoder as t2d
import zstandard
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stalfos_layer import sarc_files  # noqa: E402  (the dump's ZsDic dictionaries, as the AI patch reads them)

# The pictures the Quest Log page draws: (archive, texture) -> file in tex/. One-channel pictures (BC4: masks the
# game colours itself) are written white, their channel as alpha, for the page to tint.
WANTED = {
    ("Common", "MenuOpenBg_00"): "bg.png",            # the menu's dark brown field
    ("Common", "SystemMenuBg_00"): "column.png",      # the carved wooden column behind a menu's list
    ("Common", "MenuHeader_00"): "header.png",        # the gold-rimmed arch across a menu's top
    ("Common", "ChallengeMenuLine_00"): "divider.png",  # the line with a swirl, made swirled at both ends
    ("Common", "MenuBtnBase_25"): "slot.png",         # an item slot, the Collection page's octagon (cursor.png: its rim)
    ("Common", "ClearMark_00"): "done.png",           # the Triforce stamp of a finished event
    ("Common", "QuestionIcon_00"): "unknown.png",
    ("Common", "ChallengeIndexDot_00"): "dot.png",
    # the talk window, as the game draws an NPC's words
    ("Common", "MessageWindowCommonBase_00"): "talk_base.png",
    ("Common", "MessageWindowCommonDeco_00"): "talk_deco.png",    # its swirl corners
    ("Common", "MessageWindowCommonBaseSh_00"): "talk_shadow.png",
    ("Common", "MessageNameTextBg_00"): "talk_name.png",          # the speaker's name plate
    ("Common", "NextActionDot_00"): "talk_next.png",              # the "more" mark
    ("Common", "AbtnArrow_00"): "talk_more.png",                  # the chevron under a talk window's words
    # Navi's window (her hints)
    ("Common", "MessageWindowNaviBase_00"): "navi_base.png",
    ("Common", "MessageWindowNaviGlow_01"): "navi_glow.png",
    ("Common", "HUDNaviIcon_Body_00"): "navi_icon.png",
}
FONT = "Font2/Scalable/CetraDisplayPro-Medium.Nin_Ounce_NVN2.bfotf.zs"   # the game's serif for titles
MAX_SIDE = 2048   # an Image's src at most 2048 a side
MAX_PIXELS = 1 << 20   # and at most 4 MB decoded (the game's log says so for a bigger one)

# NX format (high byte) -> (decoder, bytes per 4x4 block or per pixel, block size)
FORMATS = {
    0x1A: ("bc1", 8, 4), 0x1B: ("bc2", 16, 4), 0x1C: ("bc3", 16, 4), 0x1D: ("bc4", 8, 4),
    0x1E: ("bc5", 16, 4), 0x1F: ("bc6", 16, 4), 0x20: ("bc7", 16, 4), 0x0B: ("rgba8", 4, 1),
    0x0C: ("bgra8", 4, 1), 0x02: ("r8", 1, 1), 0x09: ("rg8", 2, 1), 0x2D: ("astc", 16, 4),
}


def unzs(path, dump):
    """A .zs of the dump: plain zstd or one of the game's ZsDic dictionaries."""
    raw = open(path, "rb").read()
    zd = zstandard.ZstdDecompressor().decompress(
        open(os.path.join(dump, "Pack/ZsDic.pack.zs"), "rb").read(), max_output_size=1 << 26)
    dicts = [zd[s:e] for _, s, e in sarc_files(zd).values()]
    for d in [None] + dicts:
        try:
            dc = zstandard.ZstdDecompressor(dict_data=zstandard.ZstdCompressionDict(d)) if d else zstandard.ZstdDecompressor()
            return dc.decompressobj().decompress(raw)
        except zstandard.ZstdError:
            pass
    raise ValueError(f"cannot decompress {path}")


def deswizzle(data, wb, hb, bpb, block_height_log2):
    """Tegra block-linear tiling undone: wb x hb blocks of bpb bytes, GOBs of 64 bytes x 8 rows."""
    gob_h = 1 << block_height_log2
    gobs_w = -(-(wb * bpb) // 64)
    y, x = np.mgrid[0:hb, 0:wb]
    xb = x * bpb
    addr = ((y // (8 * gob_h)) * 512 * gob_h * gobs_w + (xb // 64) * 512 * gob_h + (y % (8 * gob_h) // 8) * 512
            # inside a GOB (found on this game's files, smoothest of every order): 16-byte sectors y0, y1, x4, y2, x5
            + ((xb % 64) // 32) * 256 + ((y % 8) // 4) * 128 + ((xb % 32) // 16) * 64 + ((y % 4) // 2) * 32
            + (y % 2) * 16 + (xb % 16))
    idx = (addr.reshape(-1, 1) + np.arange(bpb)).reshape(-1)
    buf = np.frombuffer(data, np.uint8)
    if idx.max() >= len(buf):
        buf = np.concatenate([buf, np.zeros(idx.max() + 1 - len(buf), np.uint8)])
    return buf[idx].tobytes()


def textures(bntx):
    """(name, PIL image) of each texture's first level."""
    b = bntx
    at = 0
    while True:
        at = b.find(b"BRTI", at)
        if at < 0:
            return
        i = at
        at += 4
        fmt = struct.unpack_from("<I", b, i + 0x1C)[0] >> 8
        w, h = struct.unpack_from("<2i", b, i + 0x24)
        layout = struct.unpack_from("<I", b, i + 0x34)[0] & 7
        size = struct.unpack_from("<I", b, i + 0x50)[0]
        name_at, _, ptrs = struct.unpack_from("<3q", b, i + 0x60)
        if fmt not in FORMATS or not (0 < w <= 8192 and 0 < h <= 8192) or not (0 < ptrs < len(b)):
            continue
        n = struct.unpack_from("<H", b, name_at)[0]
        name = b[name_at + 2:name_at + 2 + n].decode("utf-8", "replace")
        data_at = struct.unpack_from("<q", b, ptrs)[0]
        kind, bpb, bs = FORMATS[fmt]
        wb, hb = -(-w // bs), -(-h // bs)
        lin = deswizzle(b[data_at:data_at + size], wb, hb, bpb, layout)
        try:
            if bs == 4:
                bgra = t2d.decode_astc(lin, wb * 4, hb * 4, 4, 4) if kind == "astc" else getattr(t2d, f"decode_{kind}")(lin, wb * 4, hb * 4)
                im = Image.frombytes("RGBA", (wb * 4, hb * 4), bgra, "raw", "BGRA").crop((0, 0, w, h))
            elif kind in ("rgba8", "bgra8"):
                im = Image.frombytes("RGBA", (w, h), lin, "raw", kind.upper()[:4])
            elif kind == "r8":
                im = Image.frombytes("L", (w, h), lin).convert("RGBA")
            else:
                a = np.frombuffer(lin, np.uint8).reshape(h, w, 2)
                im = Image.fromarray(np.dstack([a[..., 0], a[..., 1], np.zeros_like(a[..., 0]), np.full_like(a[..., 0], 255)]))
        except Exception as e:  # noqa: BLE001  (one odd texture does not stop the rest)
            print(f"  {name}: {kind} {w}x{h}: {e}")
            continue
        yield name, im, kind


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    dump = sys.argv[1]
    every = sys.argv[3] if len(sys.argv) > 3 and sys.argv[2] == "--all" else None
    out = every or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tex")
    os.makedirs(out, exist_ok=True)
    wrote = 0
    sizes = {}
    for arc in sorted({a for a, _ in WANTED} | ({"Common", "ZeldaNotes"} if every else set())):
        path = os.path.join(dump, "UI/Layout2Archive", f"{arc}.Product.100.Nin_Ounce_NVN2.bntx.zs")
        for name, im, kind in textures(unzs(path, dump)):
            dest = f"{arc}_{name}.png" if every else WANTED.get((arc, name))
            if not dest:
                continue
            if not every:
                im = shape(im, kind, dest)
                sizes[dest] = im.size
                if dest == "slot.png":   # the cursor: the slot's rim, white, as the game rings a chosen slot
                    a = im.getchannel("A").point(lambda v: 255 if v > 40 else 0)
                    rim = ImageChops.subtract(a.filter(ImageFilter.MaxFilter(13)), a.filter(ImageFilter.MinFilter(3)))
                    ring = Image.new("RGBA", im.size, (255, 255, 255, 0))
                    ring.putalpha(rim.filter(ImageFilter.GaussianBlur(1.2)))
                    ring.save(os.path.join(out, "cursor.png"))
                    sizes["cursor.png"] = ring.size
            im.save(os.path.join(out, dest))
            wrote += 1
    if not every:
        titles(dump, out, sizes)
        messages(dump, out, sizes)
        with open(os.path.join(out, "index.json"), "w", encoding="utf-8") as f:
            json.dump({k: list(v) for k, v in sorted(sizes.items())}, f, indent=1)
    print(f"ui_textures: {len(sizes) if not every else wrote} pictures in {out}")
    missing = [f"{arc}/{name}" for (arc, name), dest in WANTED.items() if dest not in sizes] if not every else []
    if missing:
        print(f"ui_textures: not in this dump: {', '.join(missing)}: the mod draws plain colours where they are missing")


def shape(im, kind, dest):
    """A mask made white with its channel as alpha; the divider swirled at both ends; at most MAX_SIDE a side."""
    if kind == "bc4":
        a = im.getchannel("R")
        im = Image.new("RGBA", im.size, (255, 255, 255, 0))
        im.putalpha(a)
    if dest == "divider.png":
        box = im.getbbox() or (0, 0, *im.size)
        im = im.crop(box)
        both = Image.new("RGBA", (im.width * 2, im.height))
        both.paste(im.transpose(Image.FLIP_LEFT_RIGHT), (0, 0))
        both.paste(im, (im.width, 0))
        im = both
    if dest == "slot.png":
        im = im.crop(pad(im.getbbox() or (0, 0, *im.size), im.size, 12))
    k = min(1.0, MAX_SIDE / max(im.size), (MAX_PIXELS / (im.width * im.height)) ** 0.5)
    if k < 1:
        im = im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), Image.LANCZOS)
    return im


def pad(box, size, n):
    return max(0, box[0] - n), max(0, box[1] - n), min(size[0], box[2] + n), min(size[1], box[3] + n)


def cetra(dump, name):
    """One of the game's Cetra faces as an OpenType file (unscrambled: a word XORed over it, found from "OTTO")."""
    raw = unzs(os.path.join(dump, "Font2/Scalable", f"CetraDisplayPro-{name}.Nin_Ounce_NVN2.bfotf.zs"), dump)[8:]
    key = bytes(a ^ b for a, b in zip(raw[:4], b"OTTO"))
    otf = bytes(c ^ key[i % 4] for i, c in enumerate(raw))
    return otf if otf[:4] == b"OTTO" else None


SAY_SCALE = 1.5     # drawn at 1.5x and shown at 1x: sharp at 1440p too
SAY_SIZE = 34       # the game's talk window: about 34 px at 1080p, lines about 1.45 apart, wrapped at 900 px
SAY_WRAP = 860     # the window's text column: 1100 less its swirl ends (120 + 100), a little spare
SAY_RED = (255, 106, 61, 255)


def say_runs(text):
    """'[r]red[/r] plain' as (word, red) pairs, the spaces kept on the words before them."""
    out = []
    for i, part in enumerate(re.split(r"\[r\](.*?)\[/r\]", text)):
        for w in re.findall(r"\S+\s*|\s+", part):
            out.append((w, i % 2 == 1))
    return out


def messages(dump, out, sizes):
    """Every message without a {value} in strings/<lang>.json drawn in the game's talk window face (Cetra Display
    Regular), cream white with its [r] words in the game's warm red, wrapped as the game wraps: say_<lang>_<key>.png.
    The window shows the picture in place of its text; a message with values stays in the menu font."""
    otf = cetra(dump, "Regular")
    if not otf:
        print("ui_textures: the talk font could not be read: messages stay in the menu font")
        return
    font = ImageFont.truetype(io.BytesIO(otf), round(SAY_SIZE * SAY_SCALE))
    step, wrap = round(SAY_SIZE * 1.45 * SAY_SCALE), SAY_WRAP * SAY_SCALE
    root = os.path.join(os.path.dirname(out), "strings")
    if not os.path.isdir(root):
        print("ui_textures: no strings/ beside tex/ (run it in the mod's folder): messages stay in the menu font")
        return
    for f in sorted(os.listdir(root)):
        if not f.endswith(".json"):
            continue
        lang = f[:-5]

        def walk(d, p=""):
            for k, v in d.items():
                if isinstance(v, dict):
                    yield from walk(v, p + k + ".")
                elif isinstance(v, str) and "{" not in v and not (p + k).startswith(("quest.", "hud.", "settings.")):
                    yield p + k, v

        for key, text in walk(json.load(open(os.path.join(root, f), encoding="utf-8"))):
            lines, cur, x = [], [], 0.0
            for w, red in say_runs(text):
                wl = font.getlength(w.rstrip())
                if cur and x + wl > wrap:
                    lines.append(cur); cur, x = [], 0.0
                    w = w.lstrip()
                    if not w:
                        continue
                cur.append((w, red)); x += font.getlength(w)
            if cur:
                lines.append(cur)
            width = int(max(sum(font.getlength(w) for w, _ in ln) for ln in lines)) + 8
            im = Image.new("RGBA", (width, step * len(lines) + 8), (255, 255, 255, 0))
            d = ImageDraw.Draw(im)
            for row, ln in enumerate(lines):
                x = 4
                for w, red in ln:
                    d.text((x, 4 + row * step), w, font=font, fill=SAY_RED if red else (255, 255, 255, 255))
                    x += font.getlength(w)
            name = f"say_{lang}_{key}.png"
            im.save(os.path.join(out, name))
            sizes[name] = im.size


def titles(dump, out, sizes):
    """The page's titles drawn in the game's serif (its font file, unscrambled here: a word XORed over the OpenType
    file, found from the file's own first word, "OTTO"), white, for the page to tint: tex/title_<key>.png."""
    raw = unzs(os.path.join(dump, FONT), dump)[8:]
    key = bytes(a ^ b for a, b in zip(raw[:4], b"OTTO"))
    otf = bytes(c ^ key[i % 4] for i, c in enumerate(raw))
    if otf[:4] != b"OTTO":
        print("ui_textures: the title font could not be read: titles stay in the menu font")
        return
    strings = json.load(open(os.path.join(os.path.dirname(out), "strings", "en.json"), encoding="utf-8"))["quest"]
    texts = {"page": strings["title"], **{k: v for k, v in strings.get("names", {}).items()}}
    font = ImageFont.truetype(io.BytesIO(otf), 112)
    for k, text in texts.items():
        l, t, r, b = font.getbbox(text)
        im = Image.new("RGBA", (r - l + 16, b - t + 16), (255, 255, 255, 0))
        ImageDraw.Draw(im).text((8 - l, 8 - t), text, font=font, fill=(255, 255, 255, 255))
        name = f"title_{k}.png"
        im.save(os.path.join(out, name))
        sizes[name] = im.size


if __name__ == "__main__":
    main()
