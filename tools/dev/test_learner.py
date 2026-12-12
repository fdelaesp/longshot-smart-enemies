"""py -3.13 -I test_learner.py: the learner's parser on a sample log (no game needed)."""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import learner  # noqa: E402

SAMPLE = """[hos host] run_id: abc123
[hos sead::MainThread] script runtime: started fdelaesp/smartenemies 0.7.16
[hos sead::MainThread] script runtime: started fdelaesp/nemesis 0.5.1
[hos sead::MainThread] mod runtime: fdelaesp/smartenemies: [SE-J] start {"smart":true,"maxLife":12}
[hos sead::MainThread] mod runtime: fdelaesp/smartenemies: [SE-J] scene {"map":"Market_Adult"}
[hos sead::MainThread] mod runtime: fdelaesp/smartenemies: smartenemies: shadow link appears (adult) in Market_Adult, his hits x1.5
[hos sead::MainThread] mod runtime: fdelaesp/smartenemies: [SE-J] hit Enemy_MiddleBoss_DarkLink {"by":"Enemy_MiddleBoss_DarkLink","amount":12,"life":0}
[hos sead::MainThread] mod runtime: fdelaesp/smartenemies: [SE-J] GLITCH stuck {"type":"Enemy_MiddleBoss_DarkLink","bhv":"InterruptDrown"}
[hos sead::MainThread] mod runtime: fdelaesp/smartenemies: smartenemies: Link set alight
"""


def run():
    d = tempfile.mkdtemp()
    p = os.path.join(d, "longshot_log.txt")
    open(p, "w", encoding="utf-8").write(SAMPLE)
    s = learner.parse(p)
    assert s["id"] == "abc123" and s["version"] == "0.7.16" and s["nemesis"] == "0.5.1", s
    assert [g["kind"] for g in s["glitches"]] == ["stuck", "crash"], s["glitches"]   # no shutdown line: a crash
    assert s["glitches"][0]["map"] == "Market_Adult"
    assert len(s["hits"]) == 1 and s["hits"][0]["amount"] == 12
    assert any(k == "shadow" for _, k, _ in s["events"]) and any(k == "burn" for _, k, _ in s["events"])
    open(p, "a", encoding="utf-8").write("[hos host] stop: close work done (host tail 11 ms)\n")
    s = learner.parse(p)
    assert [g["kind"] for g in s["glitches"]] == ["stuck"], "a clean exit is no crash"
    md = learner.report([s])
    assert "| stuck | 1 |" in md and "Enemy_MiddleBoss_DarkLink | 1 | 12 | 12 | 0 | 1 |" in md, md
    print("test_learner: ok")


if __name__ == "__main__":
    run()
