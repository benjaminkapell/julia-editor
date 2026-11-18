"""wordcheck.py <raw.mp4> <edit.json> <raw-transcript.json> [disfluency.json] -> JSON {"lost": [{"at", "text"}], "cuts": n, "removed": [...]}

The proof that the pause cut kept every spoken word (Ben, 2026-10-21: "committed" was cut out of the Bob Hanning
clip while the captions still showed it). It listens to exactly what was cut out: every gap between two kept pieces
of the clip's body must be silence or a filler ("äh"). A gap with audible sound in it is transcribed twice (plainly and
with a filler prompt); if Whisper hears the same real word both times, it is reported with the clip time where it went missing ("at", seconds in the clip).
Comparing two transcripts of source and clip instead would flag every word Whisper hears differently.
Stumbles the editor's cut switch took out on purpose (tools/disfluency.py) count like fillers and are listed as "removed".
"""
import difflib
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

FILLERS = {"äh", "ähm", "öh", "öhm", "ehm", "hm", "hmm", "mhm", "ähh", "ähmm", "mm", "mmh", "ah", "oh", "um", "uh"}


NOISE = {}


def noise_floor(path):
    """The silence level for this file: -32 dB, or 26 dB under the loud part of quiet speech (same as tools/reframe.py)."""
    if path not in NOISE:
        import numpy as np
        pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True).stdout
        x = np.frombuffer(pcm, np.float32)
        NOISE[path] = -32.0
        if len(x) > 16000:
            db = np.array([20 * np.log10(np.sqrt(np.mean(x[i:i + 160] ** 2)) + 1e-9) for i in range(0, len(x) - 160, 160)])
            NOISE[path] = min(-32.0, float(np.percentile(db, 90)) - 26)
    return NOISE[path]


def silences(path, a, b):
    out = subprocess.run(["ffmpeg", "-v", "info", "-ss", f"{a:.3f}", "-to", f"{b:.3f}", "-i", path, "-vn", "-af",
                          f"silencedetect=noise={noise_floor(path):.1f}dB:d=0.18", "-f", "null", "-"], capture_output=True, text=True).stderr
    st = [float(x) for x in re.findall(r"silence_start: (-?[0-9.]+)", out)]
    en = [float(x) for x in re.findall(r"silence_end: ([0-9.]+)", out)]
    return [(a + max(0.0, s0), a + e0) for s0, e0 in zip(st, en + [b - a] * (len(st) - len(en)))]


def hear(path, a, b, prompt=None):
    import mlx_whisper
    with tempfile.TemporaryDirectory() as tmp:
        wav = str(Path(tmp) / "a.wav")
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", f"{max(0.0, a):.3f}", "-to", f"{b:.3f}", "-i", path,
                        "-vn", "-ac", "1", "-ar", "16000", wav], check=True)
        return mlx_whisper.transcribe(wav, path_or_hf_repo="mlx-community/whisper-large-v3-turbo", language="de", initial_prompt=prompt,
                                      condition_on_previous_text=False, temperature=0.0, verbose=None).get("text", "").strip()


def main(raw, edit_path, transcript, drop_path=None):
    edit = json.load(open(edit_path))
    fps = (edit["f1"] - edit["f0"]) / edit["source_duration"]  # the download's frame rate (25, 29.97, ...)
    t0 = edit["start"]
    fillers = [w for w in json.load(open(transcript)).get("words", []) if re.sub(r"[^\wäöüß]", "", w["w"].lower()) in FILLERS]
    drops = json.load(open(drop_path)).get("drop", []) if drop_path and Path(drop_path).exists() else []
    fillers += drops  # cut on purpose: not lost
    dropped = {re.sub(r"[^\wäöüß]", "", d["w"].lower()) for d in drops}
    body = sorted((p for p in edit["timeline"] if not p["cold"]), key=lambda p: p["a"])
    lost, cuts = [], 0
    # Whisper's own transcript of the whole section, in context, is the surest sign a word was said: a real word that
    # lost more than half of itself to cuts, while there was sound, is lost (Julia Editor, 2026-11-18: "Eltern" and
    # "Männer" were cut as "äh"s; listening to the gap alone with the filler prompt heard "äh" and let it pass)
    kept = [(t0 + p["a"] / fps, t0 + p["b"] / fps) for p in body]
    in_body = lambda t: kept and kept[0][0] - 0.05 <= t <= kept[-1][1] + 0.05
    all_words = json.load(open(transcript)).get("words", [])
    for w in all_words:
        k = re.sub(r"[^\wäöüß]", "", w["w"].lower())
        if not k or k in FILLERS or any(abs(w["s"] - d["s"]) < 0.05 for d in drops) or not in_body((w["s"] + w["e"]) / 2):
            continue
        span = max(0.01, w["e"] - w["s"])
        inside = sum(max(0.0, min(w["e"], y) - max(w["s"], x)) for x, y in kept)
        if inside >= 0.5 * span:
            continue
        cut = [(max(w["s"], x), min(w["e"], y)) for x, y in zip([w["s"]] + [y for _, y in kept], [x for x, _ in kept] + [w["e"]]) if min(w["e"], y) > max(w["s"], x)]
        loud = sum(e - s for s, e in cut) - sum(max(0.0, min(e, y) - max(s, x)) for s, e in cut for x, y in silences(raw, w["s"], w["e"]))
        if loud >= 0.12:
            prev = max([p for p in body if t0 + p["b"] / fps <= w["e"] + 0.05], key=lambda p: p["b"], default=body[0])
            lost.append({"at": round((prev["o"] + prev["b"] - prev["a"]) / fps, 2), "text": w["w"], "a": round(w["s"] - 0.05, 3), "b": round(w["e"] + 0.05, 3), "why": "transcript"})
    for p, q in zip(body, body[1:]):
        if q["a"] <= p["b"]:
            continue
        cuts += 1
        a, b = t0 + p["b"] / fps, t0 + q["a"] / fps
        quiet = sum(max(0.0, min(b, y) - max(a, x)) for x, y in silences(raw, a, b))
        filler = sum(max(0.0, min(b, w["e"]) - max(a, w["s"])) for w in fillers)
        if (b - a) - quiet - filler < 0.15:
            continue
        text = hear(raw, a - 0.05, b + 0.05)
        # Whisper's stock hallucinations on noise, and English/French scraps in a German clip
        if re.search(r"untertitel|amara|zdf|swr|thank|vous|merci|you\b", text, re.I):
            continue
        real = lambda t: {x for x in (re.sub(r"[^\wäöüß]", "", w.lower()) for w in t.split()) if x and x not in FILLERS}
        # a word only counts if Whisper hears it again when told to write fillers down: on an "äh" it invents words
        # ("Das war's", "Well"), never the same one twice (same check as tools/reframe.py said())
        agree = lambda xs, ys: any(x[:3] == y[:3] or difflib.SequenceMatcher(None, x, y).ratio() >= 0.6 for x in xs for y in ys)  # spelling
        again = real(hear(raw, a - 0.05, b + 0.05, "Ähm, also, äh, ich meine, ähm, ja. Äh, hm."))
        # also heard in context (a second either side): a word invented on a breath isn't in the sentence around it
        if real(text) and real(text) <= dropped and any(min(b, d["e"]) > max(a, d["s"]) for d in drops):
            continue  # only the stumble that was taken out on purpose
        if agree(real(text), again) and agree(real(text), real(hear(raw, a - 1.0, b + 1.0))):
            lost.append({"at": round((p["o"] + p["b"] - p["a"]) / fps, 2), "text": text, "a": round(a, 3), "b": round(b, 3)})  # a, b: the gap in the source
    return {"lost": lost, "cuts": cuts, "removed": [d["w"] for d in drops]}


if __name__ == "__main__":
    print(json.dumps(main(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else None), ensure_ascii=False))
