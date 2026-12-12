"""Smart Enemies in the real game, unattended: a run of its own (repo save kokiri-start, its own profile: the
player's saves are never touched), Hyrule Field at 22:00 (Stalchildren), then a scripted fight: stand, mash the
attack, hold the shield, walk and swing. Copies the game's log and prints every smartenemies line, faults and
crashes. Built on bench_v4.py's harness (switch2/bench).

    py -3.13 -I gametest.py --mod DIR --out DIR [--with-player-mods] [--seconds-each 15] [--set k=v ...]
"""
import argparse
import json
import os
import re
import shutil
import sys
import time

BENCH = os.path.join(os.path.expanduser("~"), r"Desktop\switch2\bench")
sys.path.insert(0, os.path.join(BENCH, "longshot-repo-subset", "scripts"))
sys.path.insert(0, BENCH)
from bench_v4 import set_ini  # noqa: E402
import longshot_bridge  # noqa: E402
from devtools import ab  # noqa: E402
from tours import drive, route  # noqa: E402

ab.SCENES.setdefault("dodongo", ("kokiri-start", "Dodongo's Cavern", "child", None, "Dodongo's Cavern, child (Lizalfos)"))

RT = os.path.join(os.path.expanduser("~"), r"Games\Longshot-v4\builds\default")
BUILDER = os.path.join(os.path.expanduser("~"), r"Desktop\switch2\LongshotBuilder-v4.1.0\Longshot.exe")
OPTIONS = os.path.join(os.path.expanduser("~"), r"Games\Longshot-v4\profile\settings\settings.ini")
PLAYER_PROFILE = os.path.join(os.path.expanduser("~"), r"Games\Longshot-v4\profile")
MOD_ID = "fdelaesp/smartenemies"


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--mod", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--with-player-mods", action="store_true", help="the player's other mods on too (as they play)")
    p.add_argument("--seconds-each", type=int, default=15)
    p.add_argument("--set", action="append", default=[], help="extra LONGSHOT_SET entries, mod:key=value")
    p.add_argument("--scene", default="hyrule-field-night")
    p.add_argument("--to", help="a Debug-tab teleport label (e.g. \"Forest Temple\") instead of the scene's")
    p.add_argument("--continue", dest="cont", action="store_true", help="after idle: press A through the game over (Continue), then a shot of where Link wakes")
    p.add_argument("--roll", action="store_true", help="after idle: stand 1.2 s (to be hit), then roll (stick up + A), over and over for 24 s")
    p.add_argument("--arrows", action="store_true", help="after idle: draw and shoot with X, then Y (the testkit's mode=arrows gives a bow and arrows)")
    p.add_argument("--talk", action="store_true", help="walk ahead and press A: the game's own talk window, for a shot")
    p.add_argument("--pause-pages", action="store_true", help="open the pause menu's first page and press A on it")
    p.add_argument("--pause-log", action="store_true", help="open the pause menu's System page and press its last button")
    p.add_argument("--dark-moves", action="store_true", help="after idle: jump attacks (ZL held, stick up, A) then charged spins (B held 1.5 s), at whatever is ahead (Shadow Link spawns 5 m ahead)")
    p.add_argument("--age", choices=["child", "adult"], help="with --to: the age to be")
    p.add_argument("--bounce", action="store_true", help="after the first step, go to Kokiri Forest and back (a real map reload)")
    p.add_argument("--local", action="append", default=[], help="a local RomFS mod folder (romfs/ in it), on, below the others")
    p.add_argument("--testkit", help="the test kit mod folder: spawns enemies by Link and logs where they stand")
    p.add_argument("--nemesis", help="the Nemesis mod folder, on, with Always (test) set")
    a = p.parse_args()

    d = os.path.abspath(os.path.join(a.out, time.strftime("run-%H%M%S")))
    prof = os.path.join(d, "profile")
    os.makedirs(os.path.join(prof, "saves"))
    src = json.load(open(os.path.join(PLAYER_PROFILE, "profile.json"), encoding="utf-8"))
    mods = []
    if a.with_player_mods:
        for m in src.get("mods", []):
            own = {MOD_ID} | {"local/" + os.path.basename(os.path.abspath(lm)) for lm in a.local}
            if m.get("on") and m["id"] not in own and not (a.nemesis and m["id"] == "fdelaesp/nemesis"):  # the test adds its own (--nemesis, --local)
                shutil.copytree(os.path.join(PLAYER_PROFILE, m["path"]), os.path.join(prof, m["path"]))
                mods.append(m)
    shutil.copytree(os.path.abspath(a.mod), os.path.join(prof, "mods", "smartenemies"),
                    ignore=shutil.ignore_patterns("node_modules", ".git", "*.lsmod"))
    mods.append({"id": MOD_ID, "path": "mods/smartenemies", "on": True,
                 "granted": ["state.read", "state.write", "actors.read", "actors.write", "actors.animate", "input.read", "storage", "content.add", "content.read", "ui.hud", "gfx.world", "actors.spawn", "input.write", "items.read", "ui.pausemenu", "content.patch", "ui.window", "camera.write"]})
    if a.testkit:
        shutil.copytree(os.path.abspath(a.testkit), os.path.join(prof, "mods", "setestkit"))
        mods.append({"id": "fdelaesp/setestkit", "path": "mods/setestkit", "on": True,
                     "granted": ["state.read", "actors.read", "actors.write", "actors.spawn", "content.read", "items.read", "state.write", "input.write", "items.grant", "input.read"]})
    if a.nemesis:
        shutil.copytree(os.path.abspath(a.nemesis), os.path.join(prof, "mods", "nemesis"),
                        ignore=shutil.ignore_patterns("node_modules", "types", ".git"))
        mods.append({"id": "fdelaesp/nemesis", "path": "mods/nemesis", "on": True,
                     "granted": ["state.read", "state.write", "actors.read", "actors.spawn", "storage", "content.add", "ui.hud"]})
        a.set.append("fdelaesp/nemesis:force=1")
    for lm in a.local:
        name = os.path.basename(os.path.abspath(lm))
        shutil.copytree(os.path.abspath(lm), os.path.join(prof, "mods", name))
        mods.append({"id": "local/" + name, "path": "mods/" + name, "on": True})
    src["mods"] = mods
    json.dump(src, open(os.path.join(prof, "profile.json"), "w", encoding="utf-8"), indent=2)

    opts = os.path.join(d, "options.ini")
    shutil.copyfile(OPTIONS, opts)
    set_ini(opts, [("skip_title_screen", 1), ("vsync", 2), ("frame_generation", 0)])
    sets = ["system/cheats:debug_tools=1", "system/cheats:heart_protection=" + ("0" if any(s.endswith("mode=nemesis-lose") or s.endswith(":die=1") for s in a.set) else "1"), MOD_ID + ":debug=1"] + a.set
    live = os.path.join(d, "live.txt")
    open(live, "w").close()
    empty = os.path.join(d, "empty-env.txt")
    open(empty, "w").close()
    env = dict(ab.COMMON_ENV, HOS_ENV_FILE=empty, LONGSHOT_BUILD=BUILDER, LONGSHOT_PROFILE=prof,
               HOS_INPUT_LIVE=live, LONGSHOT_SET=",".join(sets))
    env.pop("HOS_WINDOW_NOACTIVATE", None)
    trace = ab.trace_path(RT)
    if os.path.exists(trace):
        os.remove(trace)
    result = {"ok": False, "steps": []}
    session = None
    try:
        session = longshot_bridge.start_session(RT, run=os.path.join(d, "game"), user=os.path.join(d, "user"),
                                                repo_save="kokiri-start", options=opts, env=env, ready="present",
                                                timeout=3600)
        g = drive.Game(session.connect(30), d, "", live=live)
        end = time.monotonic() + 600
        while True:
            st = g.status()
            if st["map"] and st["fresh"] and st["event"] is False and st["loading"] is False:
                break
            if time.monotonic() > end:
                raise drive.Failed("not in play after 600 s: %s" % st)
            time.sleep(1)
        sc = ab.scene_of(a.scene)
        if a.to:
            sc = dict(sc, to=a.to, age=a.age or sc["age"])
        dest = ab.destination(sc, route.actions())
        if sc["age"] and st["age"] != sc["age"]:
            drive.switch_age(g, sc["age"])
        if dest:
            drive.teleport(g, dest[0], dest[1], sc["age"])
        if sc["hour"] is not None:
            g.cheat(route.TIME_ACTION + sc["hour"])
        n = a.seconds_each

        def step(name, script):
            t0 = time.monotonic()
            if script:
                g.press(script, name)
            else:
                time.sleep(n)
            st = g.status()
            result["steps"].append({"step": name, "s": round(time.monotonic() - t0, 1), "map": st.get("map"),
                                    "fps": st.get("fps")})
            try:
                g.ask("shot", timeout=60, path=os.path.join(d, "shot-%s.png" % name))
                try:   # the game's shot has no mod UI (its overlays are painted after): the screen as seen, too
                    from PIL import ImageGrab
                    ImageGrab.grab(bbox=(0, 0, 1920, 1080)).save(os.path.join(d, "screen-%s.png" % name))
                except Exception as e2:  # noqa: BLE001
                    result["steps"][-1]["screen"] = str(e2)
            except Exception as e:  # noqa: BLE001
                result["steps"][-1]["shot"] = str(e)
            print("step %s done %s" % (name, result["steps"][-1]), flush=True)

        step("idle", None)
        if a.cont:   # the testkit's die=1 killed Link during idle: A through the game-over screens, then where is he
            step("gameover", None)
            step("continue", ",".join("%.1f:A/150" % (t * 1.5) for t in range(10)))
            step("woke", None)
        if a.roll:
            for i in range(3):
                step("roll-%d" % i, ",".join("%.1f:LUP/400,%.1f:A/100,%.1f:LUP/400,%.1f:A/100" % (t + 0.8, t + 0.9, t + 1.6, t + 1.7) for t in (0, 2.2, 4.4, 6.6, 8.8)))
        if a.dark_moves:   # the smart Dark Link's counters: jump attacks, then spins
            for i in range(3):
                step("jumpslash-%d" % i, ",".join("%.1f:ZL/1400,%.1f:LUP/600,%.1f:A/100" % (t, t + 0.2, t + 0.4) for t in (0, 1.8, 3.6, 5.4)))
            for i in range(2):
                step("spin-%d" % i, ",".join("%.1f:B/1500" % t for t in (0, 2.2, 4.4)))
        if a.arrows:   # the Items page's k-th item on the item button (A), then draw and shoot with it
            for k, walk in enumerate([[], ["LDOWN"], ["LDOWN", "LDOWN", "LUP"], ["LDOWN", "LRIGHT"]]):
                seq, t = ["0:PLUS"], 0.8
                for b in ("ZL", "ZL", "ZL", "ZR", "ZR"):
                    seq.append("%.2f:%s" % (t, b)); t += 0.45
                for b in walk:
                    seq.append("%.2f:%s/120" % (t, b)); t += 0.25
                step("pick-%d" % k, ",".join(seq + ["%.2f:A" % (t + 0.3)]))
                step("pick-%d-close" % k, "0:B,0.6:B,1.4:B,2.2:B")
                step("shoot-%d" % k, "0:ZL/7000,0.4:ZR/1200,2.4:ZR/1200,4.4:ZR/1200")
        if a.talk:   # the NPC ahead (child Kakariko's gate guard): walk up, A, a shot of the game's own talk window
            step("talk", "0:LUP/1400,1.8:A,3.2:A")
            step("talk-more", "0:A")
            step("talk-close", "0:A,1:A,2:B,3:B")
        if a.bounce and dest:
            away = ab.destination(ab.scene_of("kokiri-forest"), route.actions())
            drive.teleport(g, away[0], away[1], sc["age"])
            time.sleep(8)
            drive.teleport(g, dest[0], dest[1], sc["age"])
            print("bounced to Kokiri Forest and back", flush=True)
        step("mash", ",".join("%.2f:B/120" % (t * 0.6) for t in range(int(n / 0.6))))
        step("shield", "0:R/%d" % (n * 1000))
        step("walk-swing", ",".join("%.1f:LUP/1500,%.1f:B/120,%.1f:LLEFT/500" % (t, t + 1.6, t + 2.0)
                                    for t in range(0, n, 3)))
        step("idle2", None)
        if a.pause_pages:   # the game's own Collection page (the pause menu's first), held for a shot, then closed
            step("game-collection", "0:PLUS,0.8:ZL,1.25:ZL,1.7:ZL,2.15:ZL")
            step("game-collection-close", "0:B,0.8:B,1.6:B")
        if a.pause_log:   # the pause menu's System page (4th), its last button (a mod's), A; then a look; B, B, B closes all
            seq = ["0:PLUS"] + ["%.2f:ZL" % (0.8 + i * 0.45) for i in range(3)] + ["%.2f:ZR" % (2.15 + i * 0.45) for i in range(3)]
            seq += ["%.2f:LDOWN/120" % (3.8 + i * 0.3) for i in range(8)] + ["6.4:A"]
            step("pause-log", ",".join(seq))          # its shot: the window open over the pause menu
            step("pause-log-down", "0:LDOWN/120")      # the ring one slot down
            step("pause-log-b", "0:B")                 # B: the page closes, the game's menu stays
            step("pause-close", "0:B,0.8:B,1.6:B")
        result["status"] = g.status()
        info = session.stop(timeout=30)
        shutil.copyfile(info["log"], os.path.join(d, "game-log.txt"))
        result["ok"] = True
    except Exception as e:  # noqa: BLE001
        result["error"] = "%s: %s" % (type(e).__name__, e)
        print("FAILED:", result["error"], flush=True)
        if session is not None:
            try:
                info = session.stop(timeout=15, terminate=True)
                shutil.copyfile(info["log"], os.path.join(d, "game-log.txt"))
            except Exception:  # noqa: BLE001
                pass
    logf = os.path.join(d, "game-log.txt")
    if os.path.exists(logf):
        lines = open(logf, encoding="utf-8", errors="replace").read().splitlines()
        hits = [l for l in lines if re.search(r"smartenemies|testkit|nemesis|CRASH|fault|panic", l, re.I)]
        result["log_lines"] = len(lines)
        result["mod_lines"] = hits[-150:]
        print("\n".join(hits[-150:]))
    json.dump(result, open(os.path.join(d, "result.json"), "w"), indent=2)
    print("run folder:", d)
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
