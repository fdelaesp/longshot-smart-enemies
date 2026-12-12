"""Smart Enemies learner: reads Longshot game logs, keeps what each play session did, writes ai-mod/LEARNER.md.

usage: py -3.13 -I learner.py [LOG ...]
  no LOG: the real-play logs, builds/default/diagnostics/logs/longshot_log*.txt
Each log is one session (its run_id); sessions already read are kept in .learner-state.json and not read again, so
the report keeps the history. Stdlib only. Reads the mod's "[SE-J]" journal lines and its plain log lines.
"""
import collections
import glob
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
AI = os.environ.get("LEARNER_DIR") or os.path.dirname(HERE)   # LEARNER_DIR: a test run keeps its own history
STATE = os.path.join(AI, ".learner-state.json")
REPORT = os.path.join(AI, "LEARNER.md")
REAL = os.path.join(os.path.expanduser("~"), r"Games/Longshot-v4/builds/default/diagnostics/logs/longshot_log*.txt")
NORMAL_MAX, CEILING = 12, 24   # quarter hearts (src/caps.ts)

CAUSE = {
    "stuck": "an enemy tree re-point: src/habits.ts darkRemaps (Shadow Link) or remaps/KINDS (smart kinds)",
    "over-cap": "a damage rule missing its max: src/caps.ts, src/main.ts damageRules, src/fx.ts / src/mini.ts / src/shadow.ts rules",
    "error": "the code named in `what` (src/main.ts guard)",
    "auto-off": "5 errors in a minute: see the error glitches above it (src/main.ts guard)",
    "spawn-failed": "src/shadow.ts spawn (the DarkSmart copy or the game's Dark Link)",
    "life-0-no-hit": "the mod's own life writes: src/fx.ts burn (floor) or src/items.ts burst (burstLife)",
    "crash": "the game stopped without its clean shutdown line: read the log's last lines",
}
PLAIN = [   # the mod's plain lines worth a timeline entry
    (re.compile(r"smartenemies: (shadow link .*)"), "shadow"),
    (re.compile(r"smartenemies: (Rhasgar .*)"), "rhasgar"),
    (re.compile(r"nemesis: (Rhasgar .*)"), "rhasgar"),
    (re.compile(r"smartenemies: (Link set alight|rolled the fire out)"), "burn"),
    (re.compile(r"smartenemies: (\w+ fire burst .*|\w+ will use \w+)"), "items"),
    (re.compile(r"smartenemies: (enemy hits x.*)"), "damage"),
]
J = re.compile(r"\[SE-J\] (GLITCH )?(\S+(?: Enemy_\S+)?) (\{.*\})\s*$")


def parse(path):
    """One session from one log file: {id, file, version, start, end_clean, events[], glitches[], hits[]}."""
    s = {"id": None, "file": path, "version": None, "nemesis": None, "clean": False, "events": [], "glitches": [], "hits": [], "map": "?"}
    with open(path, encoding="utf-8", errors="replace") as f:
        for n, line in enumerate(f, 1):
            line = line.rstrip("\n")
            m = re.search(r"run_id: (\w+)", line)
            if m and not s["id"]:
                s["id"] = m.group(1)
            m = re.search(r"started fdelaesp/(smartenemies|nemesis) (\S+)", line)
            if m:
                s["version" if m.group(1) == "smartenemies" else "nemesis"] = m.group(2)
            if "stop: close work done" in line or "window closed, exiting" in line:
                s["clean"] = True
            m = J.search(line)
            if m:
                try:
                    data = json.loads(m.group(3))
                except ValueError:
                    data = {"raw": m.group(3)}
                kind = m.group(2)
                if kind == "scene":
                    s["map"] = data.get("map", "?")
                if m.group(1):
                    s["glitches"].append({"kind": kind, "line": n, "map": data.get("map", s["map"]), "data": data})
                    s["events"].append((n, "GLITCH " + kind, json.dumps(data)))
                elif kind.startswith("hit "):
                    s["hits"].append(data)
                else:
                    s["events"].append((n, kind, json.dumps(data)))
                continue
            for rx, tag in PLAIN:
                m = rx.search(line)
                if m:
                    s["events"].append((n, tag, m.group(1)))
                    break
    if not s["id"]:
        s["id"] = os.path.basename(path)
    if not s["clean"]:
        s["glitches"].append({"kind": "crash", "line": n if s["events"] or s["hits"] else 0, "map": s["map"], "data": {}})
    return s


def report(sessions):
    out = ["# Smart Enemies learner", "", "Written by `ai-mod/tools/learner.py` from the game's logs. Newest session first.", ""]
    agg = collections.OrderedDict()
    for s in sessions:
        for g in s["glitches"]:
            a = agg.setdefault(g["kind"], {"n": 0, "first": s["id"], "last": s["id"], "maps": collections.Counter(), "eg": g["data"]})
            a["n"] += 1; a["last"] = s["id"]; a["maps"][g["map"]] += 1
    out += ["## Glitches", ""]
    if not agg:
        out += ["None seen.", ""]
    else:
        out += ["| Glitch | Count | First session | Last session | Scenes | Example | Likely cause |", "|---|---|---|---|---|---|---|"]
        for k, a in agg.items():
            maps = ", ".join(f"{m} ({c})" for m, c in a["maps"].most_common(3))
            eg = json.dumps(a["eg"])[:80].replace("|", "/")
            out.append(f"| {k} | {a['n']} | {a['first'][:8]} | {a['last'][:8]} | {maps} | `{eg}` | {CAUSE.get(k, '?')} |")
        out.append("")
    out += ["## Hits taken (quarter hearts; caps: 12 our enemies, 24 any)", "", "| Enemy | Hits | Min | Max | Over cap | Deaths |", "|---|---|---|---|---|---|"]
    per = collections.defaultdict(list); deaths = collections.Counter()
    for s in sessions:
        for h in s["hits"]:
            per[str(h.get("by"))].append(h.get("amount", 0))
            if h.get("life") == 0:
                deaths[str(h.get("by"))] += 1
    for by, v in sorted(per.items(), key=lambda kv: -len(kv[1])):
        over = sum(1 for x in v if x > CEILING)
        out.append(f"| {by} | {len(v)} | {min(v)} | {max(v)} | {over} | {deaths[by]} |")
    out.append("")
    out += ["## Sessions", ""]
    for s in reversed(sessions):
        out.append(f"### {s['id'][:8]} ({os.path.basename(s['file'])}): smartenemies {s['version']}, nemesis {s['nemesis']}, "
                   f"{'clean exit' if s['clean'] else 'NO CLEAN EXIT (crash?)'}, {len(s['hits'])} hits, {len(s['glitches'])} glitches")
        out.append("")
        ev = s["events"]
        for n, kind, text in ev[:40]:
            out.append(f"- line {n}: **{kind}** {text[:140]}")
        if len(ev) > 40:
            out.append(f"- ... {len(ev) - 40} more")
        out.append("")
    return "\n".join(out)


def main(argv):
    paths = argv or sorted(glob.glob(REAL), key=os.path.getmtime)
    state = json.load(open(STATE, encoding="utf-8")) if os.path.exists(STATE) else {"sessions": []}
    known = {s["id"] for s in state["sessions"]}
    new = 0
    for p in paths:
        s = parse(p)
        if s["id"] in known:
            continue
        state["sessions"].append(s); known.add(s["id"]); new += 1
    json.dump(state, open(STATE, "w", encoding="utf-8"))
    open(REPORT, "w", encoding="utf-8").write(report(state["sessions"]))
    g = sum(len(s["glitches"]) for s in state["sessions"])
    print(f"learner: {new} new session(s), {len(state['sessions'])} kept, {g} glitch(es): {REPORT}")


if __name__ == "__main__":
    main(sys.argv[1:])
