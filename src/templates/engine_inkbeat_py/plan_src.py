"""Word-anchored plan source for The Great Emu War (1932) vertical inkbeat Short."""
import json
import re
import sys
from pathlib import Path

FPS = 30
LEAD = 2

SHOTS = [
    ("S01", (1, "In", 1), "day", "Low hero 3/4 medium on khaki soldier in outback wheatbelt, face at 38%, unlit 1932 sign"),
    ("S02", (1, "On", 1), "day", "Two-beat comic reveal: tight low close-up on soldier, fast pull-out to towering 2m goofy emu"),
    ("S03", (1, "Twenty", 1), "dusk", "Wide establishing warm dusk wheatfield with swarm of emus, barn, windmill, unlit 20,000 EMUS sign"),
    ("S04", (1, "So", 1), "cold", "Low hero shot of vintage truck with mounted Lewis gun and 10,000 ROUNDS ammo crates"),
    ("S05", (1, "Wrong.", 1), "lamp", "Dramatic dust/smoke whip-punch: jammed gun clanks, emus sprint 50 km/h and split into guerrilla squads"),
    ("S06", (1, "One", 1), "golden", "Golden sunset payoff: defeated soldier waves white flag, victorious emu beside BIRDS 1 - 0 HUMANS board"),
]

ACCENT = {(1, "war."), (1, "birds."), (1, "Wrong."), (1, "zero.")}

TAGS = [
    (1, "thirty-two,", "1932", "painted on wooden farm gate post"),
    (1, "Twenty", "20,000 EMUS", "painted on wooden wheatbelt sign"),
    (1, "ten", "10,000 ROUNDS", "stenciled on military ammo crate"),
    (1, "Birds", "BIRDS 1 - 0 HUMANS", "painted on wooden farm scoreboard"),
]

# Camera beats anchored to exact words (~25 beats across 26.4s => ~56.8 beats/min target!)
BEATS = [
    (1, "In", 1, "PUSH", 0.63, 0.14),
    (1, "Australia", 1, "ORBIT", 0.70, 18.0),
    (1, "war.", 1, "PUNCH", 0.22, 0.14),
    (1, "On", 1, "MACRO", 0.45, 0.28),
    (1, "giant", 1, "PULL", 0.66, -0.22),
    (1, "birds.", 1, "SHAKE", 0.35, 0.003),
    (1, "Twenty", 1, "CRANE", 0.70, 0.25),
    (1, "emus", 1, "DOLLY", 0.75, 0.25),
    (1, "eating", 1, "PUSH", 0.63, 0.15),
    (1, "farms.", 1, "ORBIT", 0.70, 20.0),
    (1, "So", 1, "WHIP", 0.28, 25.0),
    (1, "soldiers", 1, "PUSH", 0.63, 0.15),
    (1, "two", 1, "DOLLY", 0.75, 0.24),
    (1, "ten", 1, "MACRO", 0.60, 0.26),
    (1, "Easy", 1, "ORBIT", 0.65, 16.0),
    (1, "Wrong.", 1, "PUNCH", 0.22, 0.18),
    (1, "jammed,", 1, "SHAKE", 0.38, 0.003),
    (1, "sprinted", 1, "WHIP", 0.28, -25.0),
    (1, "fifty", 1, "DOLLY", 0.72, 0.28),
    (1, "split", 1, "CRANE", 0.70, 0.25),
    (1, "squads.", 1, "ORBIT", 0.70, 22.0),
    (1, "One", 1, "PULL", 0.75, -0.18),
    (1, "gave", 1, "PUSH", 0.63, 0.14),
    (1, "Final", 1, "TILT", 0.63, 14.0),
    (1, "Birds", 1, "PUNCH", 0.22, 0.14),
    (1, "zero.", 1, "ORBIT", 0.70, 15.0),
]

SFX_CUES = [
    (1, "war.", "war_horn"),
    (1, "birds.", "emu_squawk"),
    (1, "eating", "wheat_chomp"),
    (1, "guns", "bolt_cock"),
    (1, "Wrong.", "record_scratch"),
    (1, "jammed,", "gun_jam_clank"),
    (1, "sprinted", "whoosh_sprint"),
    (1, "gave", "sad_trombone"),
    (1, "zero.", "victory_ding"),
]

def norm(w):
    return re.sub(r"[^a-z0-9'-]", "", w.lower())

def load(p):
    words = []
    for tr in json.loads(Path(p).read_text(encoding="utf8"))["turns"]:
        for w in tr["words"]:
            words.append({"turn": tr["turn"], "w": w["w"], "t": w["t"], "end": w["end"]})
    if not words:
        raise SystemExit(f"no words in {p}")
    return words

def find(words, turn, word, nth=1):
    k = 0
    for w in words:
        if w["turn"] == turn and norm(w["w"]) == norm(word):
            k += 1
            if k == nth:
                return w
    raise SystemExit(f"anchor not found: turn {turn} word {word!r} #{nth}")

def chunk_count(words):
    letters = lambda s: len(re.sub(r"[^a-z0-9]", "", s.lower()))
    i = n = 0
    while i < len(words):
        w = words[i]["w"]
        nx = words[i + 1]["w"] if i + 1 < len(words) else None
        two = nx is not None and not re.search(r"[.?!,]$", w) and letters(w) <= 4 and letters(nx) <= 5 \
            and letters(w) + letters(nx) <= 9
        i += 2 if two else 1
        n += 1
    return n

def main(p, out):
    out = Path(out)
    words = load(p)
    total = round(words[-1]["end"] + 0.7, 3)  # picture ends ~0.7s after last word
    shots = []
    for i, (sid, (tn, wd, nth), mood, note) in enumerate(SHOTS):
        t0 = 0.0 if i == 0 else find(words, tn, wd, nth)["t"]
        shots.append({"id": sid, "t": round(t0, 3), "mood": mood, "note": note})
    for a, b in zip(shots, shots[1:] + [{"t": total}]):
        a["end"] = round(b["t"], 3)
    accent_words = sorted({norm(wd) for _, wd in ACCENT})
    tags = [{"text": tx, "t": round(find(words, tn, wd)["t"], 3), "note": nt} for tn, wd, tx, nt in TAGS]
    beats = []
    for tn, wd, nth, kind, dur, amt in BEATS:
        t0 = max(0.0, round(find(words, tn, wd, nth)["t"] - 6 / FPS, 3))  # start ~6 frames before word
        beats.append({"t": t0, "kind": kind, "dur": dur, "amt": amt, "word": wd})
    sfx = [{"t": round(find(words, tn, wd)["t"], 3), "kind": kind, "word": wd} for tn, wd, kind in SFX_CUES]

    bpm = len(beats) / (total / 60.0)
    print(f"{len(shots)} shots, {len(beats)} beats ({bpm:.1f} beats/min), {chunk_count(words)} caption chunks, "
          f"{len(tags)} tags, {len(sfx)} SFX cues, total={total:.2f}s")

    rows = [[w["w"], round(w["t"], 3), round(w["end"], 3)] for w in words]
    out.write_text(
        "// generated by plan/plan_src.py; do not edit\n"
        f"export const FPS = {FPS};\nexport const DURATION = {round(total * FPS)};\n"
        f"export const SHOTS = {json.dumps(shots)} as const;\n"
        f"export const BEATS = {json.dumps(beats)} as const;\n"
        f"export const WORDS = {json.dumps(rows)} as const;\n"
        f"export const ACCENT_WORDS = {json.dumps(accent_words)} as const;\n"
        f"export const TAGS = {json.dumps(tags)} as const;\n"
        f"export const SFX = {json.dumps(sfx)} as const;\n", encoding="utf8")
    plan = out.parent.parent / "plan.json"
    plan.write_text(json.dumps({
        "fps": FPS, "duration_s": total, "shots": shots, "beats": beats,
        "words": rows, "accent_words": accent_words, "tags": tags, "sfx": sfx
    }, indent=2), encoding="utf8")
    print("wrote", out, "and", plan)

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "vo/timings.json", sys.argv[2] if len(sys.argv) > 2 else "src/plan.gen.ts")
