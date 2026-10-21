"""reframe.py — a 16:9 BTA episode section -> a 9:16 TikTok clip, shot like a camera operator would.

    reframe.py locate <transcript.json> <hook line> <length>        -> {"start", "end"} in the file's time
    reframe.py plan   <raw.mp4> <transcript.json> <start> <end> <edit.json> [--emphasis e.json] [--transcript-out t.json]
    reframe.py render <raw.mp4> <edit.json> <out.mp4> [--base <base.mp4>]

The YouTube episodes cut between three cameras: guest close-up, Mark close-up and a wide shot of the
table. Everything is counted in frames of the same decode (trim by frame number), so a new framing starts
on exactly the first frame of the new shot: cut detection and rendering can't drift apart.
  close  a virtual camera on the face: it holds still while the face moves a little (dead zone) and eases
         along a smoothed path when it moves more, so it never jitters
  wide   stacked split, guest on top and Mark below (the BTA TikTok format); each half is a still frame
Who is the guest: the two people are told apart by the colour of their shirt (both shoulders; the mic sits
in the middle); the guest is the one with the most close-up time in the clip.
TikTok pacing (Ben, 2026-10-20): fillers ("äh", "ähm") and pauses longer than GAP_KEEP are cut out (jump
cuts with a short audio crossfade); the clip opens cold with its strongest line (emphasis.json "cold_open")
and then starts the story. The camera never stands still: every piece creeps in slowly, jump cuts inside a
shot alternate the zoom level, the words Claude picked get a slow push (or a snap zoom for the punchline)
that lands on the word. Close-ups only; the face stays tracked. All output times are on the new
timeline; edit.json "timeline" maps every output frame back to its source frame.
Half-screen graphics (edit.json "halves", set from the plan before each render): while one covers a half,
a close-up is reframed into the other half (a medium shot of the speaker, like the stacked split), so the
graphic takes a true half of the screen and never covers the face. Zooms pause there.
Rendering is frame by frame with sub-pixel crop boxes (Pillow), because ffmpeg's crop/zoompan snap to whole
pixels and make slow moves shimmer. --base also writes the same framing without zooms (for CapCut, which
gets the zooms as keyframes). The burned-in "Behind The Athletes" logo is blanked before cropping.
"""
import json
import re
import subprocess
import sys
import tempfile
from difflib import SequenceMatcher
from pathlib import Path

import Quartz
import Vision
from Foundation import NSURL
from PIL import Image

OUT_W, OUT_H = 1080, 1920
MIN_SHOT = 0.5            # s; shorter shots merge into the previous one
SAMPLE_EVERY = 0.2        # s between face samples
DEAD_ZONE = 0.022         # of the frame width/height: the camera ignores face moves smaller than this
SMOOTH = 0.6              # s; Gaussian smoothing of the face path
FACE_Y = 0.38             # where the face sits in a close-up (from the top)
# zooms on the words Claude picked: strength 1 = slow push, 2 = snap zoom (the punchline)
ZOOM = {1: {"push": 0.9, "hold": 1.0, "out": 0.8, "scale": 1.12}, 2: {"push": 0.28, "hold": 1.2, "out": 0.55, "scale": 1.2}}
FILLERS = {"äh", "ähm", "öh", "öhm", "ehm", "hm", "hmm", "mhm", "ähh", "ähmm"}
GAP_KEEP = 0.28           # s; pauses up to this stay (natural rhythm), longer ones are cut out
PAD_IN, PAD_OUT = 0.05, 0.10
JUMP_LEVEL = 1.07         # zoom level that alternates at every jump cut inside a shot (hides the jump)
CREEP = 0.03              # slow push across every piece, so the picture is never still
COLD_LEVEL = 1.1          # the cold open runs a bit tighter
LOGO = (1590, 100, 200, 125)  # x, y, w, h in a 1920x1080 frame: fallback; each clip finds its own (find_logo)


def sh(*args) -> str:
    return subprocess.run(args, check=True, capture_output=True, text=True).stdout


def probe(path):
    j = json.loads(sh("ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", path))
    v = next(s for s in j["streams"] if s["codec_type"] == "video")
    n, d = map(int, (v.get("avg_frame_rate") or "25/1").split("/"))
    return {"w": v["width"], "h": v["height"], "fps": n / d if d else 25, "duration": float(j["format"]["duration"])}


def trim(f0, f1):
    return f"trim=start_frame={f0}:end_frame={f1},setpts=PTS-STARTPTS"


def find_logo(images, W, H):
    """Where this episode's burned-in "Behind The Athletes" sits (it differs a little per episode: 1540..1831 x 73..243 in
    the Kemme episode, so a fixed box left its edges). Text recognition on a few frames, top-right words only."""
    boxes = []
    for img in images:
        req = Vision.VNRecognizeTextRequest.alloc().init()
        req.setRecognitionLevel_(1)  # fast is enough for big white words
        Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(img, {}).performRequests_error_([req], None)
        for r in req.results() or []:
            word = r.topCandidates_(1)[0].string().strip().lower()
            b = r.boundingBox()
            x, y = b.origin.x, 1 - b.origin.y - b.size.height
            if word in ("behind", "the", "athletes", "behind the athletes") and x > 0.6 and y < 0.35:
                boxes.append((x, y, x + b.size.width, y + b.size.height))
    if not boxes:
        return None
    x0, y0 = min(b[0] for b in boxes) * W - 14, min(b[1] for b in boxes) * H - 12
    x1, y1 = max(b[2] for b in boxes) * W + 14, max(b[3] for b in boxes) * H + 12
    x0, y0, x1, y1 = max(2, x0), max(2, y0), min(W - 2, x1), min(H - 2, y1)  # delogo needs a pixel of margin
    return [round(x0), round(y0), round(x1 - x0), round(y1 - y0)]


def cut_frames(path, f0, f1, fps):
    """Hard cuts as clip frame numbers, from the same trimmed decode the renderer uses."""
    out = subprocess.run(["ffmpeg", "-v", "info", "-i", path, "-an", "-vf", f"{trim(f0, f1)},scale=320:-2,select='gt(scene,0.35)',showinfo",
                          "-f", "null", "-"], capture_output=True, text=True).stderr
    return [round(float(t) * fps) for t in re.findall(r"pts_time:([0-9.]+)", out)]


def load(path):
    src = Quartz.CGImageSourceCreateWithURL(NSURL.fileURLWithPath_(str(path)), None)
    return Quartz.CGImageSourceCreateImageAtIndex(src, 0, None)


def faces(img):
    req = Vision.VNDetectFaceRectanglesRequest.alloc().init()
    Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(img, {}).performRequests_error_([req], None)
    out = []
    for r in req.results() or []:
        b = r.boundingBox()
        f = {"x": b.origin.x + b.size.width / 2, "y": 1 - b.origin.y - b.size.height / 2, "h": b.size.height, "w": b.size.width}
        if f["h"] > 0.05 and not (0.8 < f["x"] < 0.95 and f["y"] < 0.2):  # not the logo, not tiny
            out.append(f)
    return out


def torso_colour(img, f):
    """Mean RGB of both shoulders under the face (the shirt; the microphone usually sits in the middle)."""
    W, H = Quartz.CGImageGetWidth(img), Quartz.CGImageGetHeight(img)
    pw, ph = f["w"] * W * 0.5, f["h"] * H * 0.45
    cy = (f["y"] + f["h"] * 1.35) * H
    cols = []
    for dx in (-0.85, 0.85):
        cx = (f["x"] + dx * f["w"]) * W
        rect = Quartz.CGRectMake(max(0, min(W - pw, cx - pw / 2)), max(0, min(H - ph, cy - ph / 2)), pw, ph)
        crop = Quartz.CGImageCreateWithImageInRect(img, rect)
        if crop is None:
            continue
        ctx = Quartz.CGBitmapContextCreate(None, 1, 1, 8, 4, Quartz.CGColorSpaceCreateDeviceRGB(), Quartz.kCGImageAlphaPremultipliedLast)
        Quartz.CGContextSetInterpolationQuality(ctx, Quartz.kCGInterpolationMedium)
        Quartz.CGContextDrawImage(ctx, Quartz.CGRectMake(0, 0, 1, 1), crop)
        data = Quartz.CGBitmapContextGetData(ctx).as_buffer(4)
        cols.append([data[0], data[1], data[2]])
    return [sum(c[i] for c in cols) / len(cols) for i in range(3)] if cols else None


def dist(a, b):
    return sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5


def norm(text):
    return " ".join(re.findall(r"\w+", text.lower()))


def locate(transcript, hook, length):
    """Where the hook sentence starts in this file, and the sentence end closest to start + length
    (26-50 s of source, so about 25-45 s once pauses are cut). The section download's own start is only roughly right."""
    words = json.load(open(transcript)).get("words", [])
    # word by word: the first place where 2+ words of the hook's opening follow each other in the transcript.
    # (Whisper often drops the hook's fillers, "Ja, ähm …", and character matching then grabbed "pro Jahr.")
    hw, tw = norm(hook).split()[:15], [norm(w["w"]) for w in words]
    sm = SequenceMatcher(None, hw, tw, autojunk=False)
    blocks = [b for b in sm.get_matching_blocks() if b.size >= 2 and b.a <= 4]
    if blocks:
        best_i, best = blocks[0].b, round(sum(b.size for b in sm.get_matching_blocks()) / max(1, len(hw)), 2)
    else:  # fall back to characters
        target = norm(hook)[:80]
        best, best_i = 0.0, 0
        for i in range(len(words)):
            window = norm(" ".join(w["w"] for w in words[i:i + 25]))[:len(target)]
            r = SequenceMatcher(None, target, window).ratio() - (0.1 if re.search(r"[.!?…]$", words[i]["w"]) else 0)
            if r > best:
                best, best_i = r, i
    # start at the beginning of that sentence: Claude words the hook from YouTube's captions, the
    # speaker often begins a few words earlier ("Ich saß …, bin ich in die Sauna gegangen")
    j = best_i
    while j > 0 and not re.search(r"[.!?…]$", words[j - 1]["w"]) and words[best_i]["s"] - words[j - 1]["s"] <= 6:
        j -= 1
    if j != best_i and not (j > 0 and re.search(r"[.!?…]$", words[j - 1]["w"])):
        j = best_i  # no real sentence start within 6 s (the file's first word isn't one): keep the matched word
    best_i = j
    start = words[best_i]["s"] if words else 0.0
    length = min(max(length * 1.1, 28), 46)  # cutting pauses takes ~10-15 % out
    ends = [w["e"] for w in words[best_i:] if re.search(r"[.!?…]$", w["w"]) and 26 <= w["e"] - start <= 50]
    # the sentence end closest to the target, preferring one that doesn't run long (TikTok: shorter wins)
    short = [e for e in ends if e - start <= length + 3]
    end = min(short or ends, key=lambda e: abs(e - start - length)) if ends else start + length
    nxt = next((w["s"] for w in words if w["s"] >= end - 0.01), None)
    end = min(end + 0.35, nxt - 0.03) if nxt is not None else end + 0.35
    return {"start": round(max(0.0, start - 0.15), 3), "end": round(end, 3), "match": round(best, 2)}


# ---------------------------------------------------------------- the camera path

def gaussian(values, sigma):
    """Smooths a list of floats (sigma in samples), edges held."""
    if sigma <= 0 or len(values) < 3:
        return list(values)
    r = int(sigma * 3)
    ws = [pow(2.718281828, -(k * k) / (2 * sigma * sigma)) for k in range(-r, r + 1)]
    out = []
    for i in range(len(values)):
        acc = tot = 0.0
        for k, w in zip(range(-r, r + 1), ws):
            j = min(max(i + k, 0), len(values) - 1)
            acc += values[j] * w
            tot += w
        out.append(acc / tot)
    return out


def median(values, k=2):
    return [sorted(values[max(0, i - k):i + k + 1])[len(values[max(0, i - k):i + k + 1]) // 2] for i in range(len(values))]


def camera_path(samples, n_frames, every):
    """Per-frame camera centre from face samples [(frame, x, y)]: outliers out (median), smoothed
    (Gaussian), then a dead zone: the camera only moves by what goes beyond it, so it holds still while
    someone talks and follows smoothly when they lean."""
    xs = gaussian(median([s[1] for s in samples]), SMOOTH / SAMPLE_EVERY)
    ys = gaussian(median([s[2] for s in samples]), SMOOTH / SAMPLE_EVERY)
    frames = [s[0] for s in samples]

    def at(vals, f):
        if f <= frames[0]:
            return vals[0]
        for i in range(1, len(frames)):
            if f <= frames[i]:
                a = (f - frames[i - 1]) / max(1, frames[i] - frames[i - 1])
                return vals[i - 1] + (vals[i] - vals[i - 1]) * a
        return vals[-1]

    path, cx, cy = [], at(xs, 0), at(ys, 0)
    for f in range(n_frames):
        tx, ty = at(xs, f), at(ys, f)
        if abs(tx - cx) > DEAD_ZONE:
            cx = tx - DEAD_ZONE if tx > cx else tx + DEAD_ZONE
        if abs(ty - cy) > DEAD_ZONE:
            cy = ty - DEAD_ZONE if ty > cy else ty + DEAD_ZONE
        path.append([round(cx, 4), round(cy, 4)])
    return path


def ease(x):  # easeInOutSine
    x = min(max(x, 0.0), 1.0)
    return 0.5 - 0.5 * __import__("math").cos(x * 3.141592653589793)


def ease(x):  # easeInOutSine
    x = min(max(x, 0.0), 1.0)
    return 0.5 - 0.5 * __import__("math").cos(x * 3.141592653589793)


def ease_out(x):  # easeOutCubic, for snap zooms
    x = min(max(x, 0.0), 1.0)
    return 1 - (1 - x) ** 3


def fallback_emphasis(words):
    """Without Claude's picks: numbers and names (capitalised mid-sentence), at least 5 s apart, max 4."""
    out, prev_end, last = [], True, -99.0
    for w in words:
        bare = re.sub(r"[^\w]", "", w["w"])
        strong = bool(re.search(r"\d", bare)) or (bare[:1].isupper() and not prev_end and len(bare) > 3)
        if strong and w["s"] - last >= 5:
            out.append({"s": w["s"], "e": w["e"], "word": w["w"], "strength": 1})
            last = w["s"]
        prev_end = bool(re.search(r"[.!?…]$", w["w"]))
    return out[:4]


def silences(path, a, b):
    """Silent stretches (clip seconds) in the source between a and b: -32 dB for at least 0.18 s."""
    out = subprocess.run(["ffmpeg", "-v", "info", "-ss", f"{a:.3f}", "-to", f"{b:.3f}", "-i", path, "-vn", "-af",
                          "silencedetect=noise=-32dB:d=0.18", "-f", "null", "-"], capture_output=True, text=True).stderr
    st = [float(x) for x in re.findall(r"silence_start: (-?[0-9.]+)", out)]
    en = [float(x) for x in re.findall(r"silence_end: ([0-9.]+)", out)]
    return [(max(0.0, s0), e0) for s0, e0 in zip(st, en + [b - a] * (len(st) - len(en)))]


def tighten(words, quiet):
    """Whisper stretches words over the pause after them ("15" for a second, a "–" for 0.6 s), so captions hang on
    while the speaker is silent and the pause can't be cut. A word ends where silence starts and starts where it
    ends; tokens without letters or digits ("–") are no words. Clip seconds in, clip seconds out."""
    joined = []
    for w in words:  # Whisper splits numbers: "2" + ".600" -> "2.600", "1" + ",5" -> "1,5"
        if joined and re.match(r"^[.,]\d", w["w"]) and re.search(r"\d$", joined[-1]["w"]):
            joined[-1] = {**joined[-1], "w": joined[-1]["w"] + w["w"], "e": w["e"]}
        else:
            joined.append(dict(w))
    out = []
    real = [w for w in joined if re.search(r"\w", w["w"])]
    for i, w in enumerate(real):
        s0, e0 = w["s"], w["e"]
        nxt = real[i + 1]["s"] if i + 1 < len(real) else None
        for a, b in quiet:
            # a silence ends the word only if nothing is said after it inside the word: a pause in the middle of a
            # word is part of it (Ben, 2026-10-21: "Club comm… itted" lost its second half to the pause cut)
            if s0 + 0.08 < a < e0 and b >= e0 - 0.05:
                e0 = a + 0.04
            if a <= s0 < b < e0:
                s0 = b - 0.03
        # sound running on past Whisper's word end (the tail of the word): the word lasts until the silence after it
        if not any(a <= e0 < b for a, b in quiet):
            tail = min((a for a, b in quiet if a >= e0), default=None)
            if tail is not None and tail - e0 <= 0.35 and (nxt is None or tail <= nxt):
                e0 = tail + 0.04
        e0 = min(e0, s0 + 0.12 + 0.09 * len(w["w"]))  # nobody says one word for two seconds
        out.append({**w, "s": round(s0, 3), "e": round(max(e0, s0 + 0.06), 3)})
    return out


def said(path, a, b):
    """Whisper on a short stretch of the source (source seconds): does it hold a real word, not just a breath or "hm"?"""
    import mlx_whisper  # loaded on first use
    with tempfile.TemporaryDirectory() as tmp:
        wav = str(Path(tmp) / "s.wav")
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", f"{max(0.0, a - 0.15):.3f}", "-to", f"{b + 0.15:.3f}", "-i", path,
                        "-vn", "-ac", "1", "-ar", "16000", wav], check=True)
        text = mlx_whisper.transcribe(wav, path_or_hf_repo="mlx-community/whisper-large-v3-turbo", language="de",
                                      condition_on_previous_text=False, verbose=None).get("text", "")
    if re.search(r"untertitel|amara|zdf|swr", text, re.I):  # Whisper's stock hallucinations on breaths and noise
        return False
    words = [re.sub(r"[^\wäöüß]", "", x.lower()) for x in text.split()]
    return any(x and x not in FILLERS | {"hm", "mm", "mmh", "ah", "oh"} for x in words)


def keep_spans(words, dur, quiet=(), said=None):
    """Speech spans (clip seconds) without fillers and long pauses. Safety net (Ben, 2026-10-21: never cut anything
    that is said): only real silence (quiet, from silences()) and fillers are cut; audible sound stays, whatever the
    word timings say. said(a, b) -> bool decides whether such sound holds a real word (not a breath or "hm")."""
    is_filler = lambda w: re.sub(r"[^\wäöüß]", "", w["w"].lower()) in FILLERS
    fillers = [w for w in words if is_filler(w)]
    spans = []
    for w in words:
        if is_filler(w):
            continue
        a, b = max(0.0, w["s"] - PAD_IN), min(dur, w["e"] + PAD_OUT)
        if spans and a - spans[-1][1] <= GAP_KEEP:
            spans[-1][1] = max(spans[-1][1], b)
        else:
            spans.append([a, b])

    # sound the word timings missed (a word Whisper started too late, a short word it didn't hear): every audible
    # stretch outside the fillers becomes a span too, so only real silence and fillers are cut
    if quiet:
        edges, t = [], 0.0
        for x, y in sorted(quiet):
            if x - t >= 0.12:
                edges.append([t, x])
            t = max(t, y)
        if dur - t >= 0.12:
            edges.append([t, dur])
        for f in sorted(fillers, key=lambda w: w["s"]):  # an "äh" stays cut, also inside a stretch of sound
            edges = [piece for a, b in edges for piece in ([[a, b]] if f["e"] <= a or f["s"] >= b else [[a, f["s"]], [f["e"], b]])]
        for a, b in edges:
            if b - a < 0.12 or any(sa <= a and b <= sb for sa, sb in spans):
                continue
            if said and not said(a, b):
                continue
            print(f"reframe: kept sound outside the words ({a:.2f}-{b:.2f} s)", file=sys.stderr)
            spans.append([max(0.0, a - PAD_IN), min(dur, b + PAD_OUT)])
        spans.sort()
    kept = []
    for a, b in spans:
        if kept and a - kept[-1][1] <= GAP_KEEP:
            kept[-1][1] = max(kept[-1][1], b)
        else:
            kept.append([a, b])
    return kept


def build_timeline(spans, cold, shots, fps, n):
    """Output pieces in order: each is a run of source frames inside one shot.
    [{a, b (source frames, clip-relative), shot, cold, o (first output frame)}]"""
    f = lambda t: min(n, max(0, round(t * fps)))
    main = [(f(a), f(b)) for a, b in spans if f(b) - f(a) >= 3]
    segs = []
    if cold:
        cs, ce = f(cold["s"]), f(cold["e"])
        segs += [(max(a, cs), min(b, ce), True) for a, b in main if min(b, ce) - max(a, cs) >= 3]
    segs += [(a, b, False) for a, b in main]
    pieces, o = [], 0
    for a, b, is_cold in segs:
        for i, s in enumerate(shots):
            x, y = max(a, s["s"]), min(b, s["e"])
            if y - x >= 2:
                pieces.append({"a": x, "b": y, "shot": i, "cold": is_cold, "o": o})
                o += y - x
    # zoom levels: jump cuts inside a shot alternate, a camera cut resets, the cold open runs tight
    prev = None
    for p in pieces:
        if p["cold"]:
            p["level"] = COLD_LEVEL
        elif prev and not prev["cold"] and prev["shot"] == p["shot"]:
            p["level"] = JUMP_LEVEL if prev["level"] == 1.0 else 1.0
        else:
            p["level"] = 1.0
        prev = p
    return pieces, o


def to_out(pieces, fps, t, cold=False):
    """A clip-relative source time on the output timeline (the main body unless cold=True), or None if cut."""
    fr = t * fps
    for p in pieces:
        if p["cold"] == cold and p["a"] <= fr <= p["b"]:
            return (p["o"] + fr - p["a"]) / fps
    return None


def zoom_events(emphasis, pieces, shots, fps):
    """A push (or a snap zoom) per picked word that lands in a close-up: it ends exactly on the word,
    holds, eases out; a camera cut ends it. Output times."""
    events = []
    for e in sorted(emphasis, key=lambda e: e["s"]):
        land = to_out(pieces, fps, e["e"])
        if land is None:
            continue
        k = next((i for i, p in enumerate(pieces) if not p["cold"] and p["o"] <= land * fps <= p["o"] + p["b"] - p["a"]), None)
        if k is None or shots[pieces[k]["shot"]]["kind"] != "close":
            continue
        i = k  # the run of pieces of the same shot (jump cuts don't stop a zoom, a camera cut does)
        while i > 0 and pieces[i - 1]["shot"] == pieces[k]["shot"] and not pieces[i - 1]["cold"]:
            i -= 1
        j = k
        while j + 1 < len(pieces) and pieces[j + 1]["shot"] == pieces[k]["shot"]:
            j += 1
        run_s, run_e = pieces[i]["o"] / fps, (pieces[j]["o"] + pieces[j]["b"] - pieces[j]["a"]) / fps
        z = ZOOM[2 if e.get("strength", 1) >= 2 else 1]
        t0 = max(run_s + 0.05, land - z["push"])
        if land - t0 < 0.2 or (events and t0 < events[-1]["t3"]):
            continue
        t3 = min(land + z["hold"] + z["out"], run_e)
        events.append({"t0": round(t0, 3), "t1": round(land, 3), "t2": round(min(land + z["hold"], t3), 3), "t3": round(t3, 3),
                       "scale": z["scale"], "snap": z["push"] < 0.5, "word": e.get("word", "")})
    return events


def zoom_at(events, t):
    z = 1.0
    for e in events:
        if e["t0"] <= t < e["t3"]:
            if t < e["t1"]:
                x = (t - e["t0"]) / (e["t1"] - e["t0"])
                k = ease_out(x) if e.get("snap") else ease(x)
            elif t < e["t2"]:
                k = 1.0
            else:
                k = 1.0 - ease((t - e["t2"]) / max(0.01, e["t3"] - e["t2"]))
            z = max(z, 1 + (e["scale"] - 1) * k)
    return z


def scale_at(p, pieces_fps, k, events):
    """Total zoom of a close-up at output frame k inside piece p: level x creep x word zoom."""
    fps = pieces_fps
    frac = (k - p["o"]) / max(1, p["b"] - p["a"])
    return p["level"] * (1 + CREEP * frac) * zoom_at(events, k / fps)


def plan(raw, transcript, start, end, dest, emphasis_path=None, transcript_out=None):
    info = probe(raw)
    fps, W, H = info["fps"], info["w"], info["h"]
    f0, f1 = round(start * fps), round(end * fps)
    n = f1 - f0
    min_shot = round(MIN_SHOT * fps)
    bounds = [0] + [c for c in cut_frames(raw, f0, f1, fps) if min_shot < c < n - min_shot] + [n]
    every = max(1, round(SAMPLE_EVERY * fps))

    # face samples: one decode of the clip, every few frames
    with tempfile.TemporaryDirectory() as tmp:
        sh("ffmpeg", "-v", "error", "-i", raw, "-an", "-vf", f"{trim(f0, f1)},select='not(mod(n\\,{every}))',scale=960:-2",
           "-vsync", "vfr", "-q:v", "3", f"{tmp}/s_%05d.jpg")
        samples, first = {}, []
        for i, p in enumerate(sorted(Path(tmp).glob("s_*.jpg"))):
            img = load(p)
            if i % 10 == 0 and len(first) < 4:
                first.append(img)
            fs = faces(img)
            for f in fs:
                f["colour"] = torso_colour(img, f)
            samples[i * every] = fs

    # the episode's logo, in source pixels (the samples are 960 wide)
    logo = find_logo(first, W, H)

    shots = []
    for s, e in zip(bounds, bounds[1:]):
        if shots and e - s < min_shot:
            shots[-1]["e"] = e
            continue
        shots.append({"s": s, "e": e})
    for shot in shots:
        mine = [(f, fs) for f, fs in samples.items() if shot["s"] <= f < shot["e"]]
        counts = sorted(len(fs) for _, fs in mine) or [0]
        typical = counts[len(counts) // 2]
        big = [ff for _, fs in mine for ff in fs if ff["h"] > 0.17]
        if typical >= 2 and len(big) < len(mine) / 2:
            # wide: the two biggest faces, median positions
            pairs = [sorted(sorted(fs, key=lambda f: -f["h"])[:2], key=lambda f: f["x"]) for _, fs in mine if len(fs) >= 2]
            two = []
            for k in range(2):
                col = [p[k] for p in pairs]
                pick = sorted(col, key=lambda f: f["x"])[len(col) // 2]
                cols = [c["colour"] for c in col if c.get("colour")]
                two.append({**pick, "colour": [sum(c[i] for c in cols) / len(cols) for i in range(3)] if cols else None})
            shot.update(kind="wide", faces=two)
        elif typical >= 1:
            # close: follow one face (the biggest at the start, then the nearest each sample)
            track, prev = [], None
            for f, fs in sorted(mine):
                if not fs:
                    continue
                pick = max(fs, key=lambda x: x["h"]) if prev is None else min(fs, key=lambda x: abs(x["x"] - prev["x"]) + abs(x["y"] - prev["y"]))
                track.append((f - shot["s"], pick["x"], pick["y"], pick))
                prev = pick
            cols = [t[3]["colour"] for t in track if t[3].get("colour")]
            hs = sorted(t[3]["h"] for t in track)
            shot.update(kind="close", face_h=hs[len(hs) // 2],
                        colour=[sum(c[i] for c in cols) / len(cols) for i in range(3)] if cols else None,
                        path=camera_path([(t[0], t[1], t[2]) for t in track], shot["e"] - shot["s"], every))
        else:
            shot.update(kind="none")

    # who is who: two shirt colours; the guest has the most close-up time
    closes = [s for s in shots if s["kind"] == "close" and s.get("colour")]
    if closes:
        a = closes[0]["colour"]
        b = max((s["colour"] for s in closes), key=lambda c: dist(c, a))
        time = {0: 0, 1: 0}
        for s in closes:
            time[0 if dist(s["colour"], a) <= dist(s["colour"], b) else 1] += s["e"] - s["s"]
        guest, host = (a, b) if time[0] >= time[1] else (b, a)
        if dist(a, b) < 40:  # every close-up shows the same person (Mark only in the wide shot): no split by noise
            guest, host = a, None
        for s in shots:
            if s["kind"] == "close" and s.get("colour"):
                s["who"] = "guest" if host is None or dist(s["colour"], guest) <= dist(s["colour"], host) else "host"
            elif s["kind"] == "wide":
                if all(f.get("colour") for f in s["faces"]):
                    s["faces"].sort(key=lambda f: dist(f["colour"], guest))  # guest first = top
                s["who"] = "both"
    for s in shots:
        s.pop("colour", None)
        for f in s.get("faces", []):
            f.pop("colour", None)

    # the new timeline: pauses and fillers out, the cold open first
    words = [{**w, "s": w["s"] - start, "e": w["e"] - start} for w in json.load(open(transcript)).get("words", []) if start <= w["s"] < end]
    quiet = silences(raw, start, end)
    words = tighten(words, quiet)
    em = json.load(open(emphasis_path)) if emphasis_path and Path(emphasis_path).exists() else {}
    if isinstance(em, list):
        em = {"picks": em}
    emphasis = em.get("picks") or fallback_emphasis(words)
    cold = em.get("cold_open")
    spans = keep_spans(words, n / fps, quiet, lambda a, b: said(raw, start + a, start + b)) or [[0.0, n / fps]]  # no words found (silence, wrong section): keep it all
    pieces, n_out = build_timeline(spans, cold, shots, fps, n)
    if not pieces:
        raise SystemExit("reframe: nothing left to show in this section (no speech found)")
    zooms = zoom_events(emphasis, pieces, shots, fps)

    # the clip's transcript on the new timeline (cold-open words appear twice: once up front, once in place).
    # Each word belongs to the run (pieces that follow each other in the source) its START falls in, so a word
    # spoken across a camera cut or a piece edge stays in the captions; its end is clamped to that run.
    runs = []
    for p in pieces:
        if runs and runs[-1]["b"] == p["a"] and runs[-1]["cold"] == p["cold"]:
            runs[-1]["b"] = p["b"]
        else:
            runs.append({"a": p["a"], "b": p["b"], "o": p["o"], "cold": p["cold"]})
    out_words = []
    for r in runs:
        r_end = (r["o"] + r["b"] - r["a"]) / fps
        for w in words:
            if r["a"] / fps <= w["s"] + 0.02 < r["b"] / fps and re.sub(r"[^\wäöüß]", "", w["w"].lower()) not in FILLERS:
                s0 = max(r["o"] / fps, (r["o"] + w["s"] * fps - r["a"]) / fps)
                e0 = min(r_end, (r["o"] + w["e"] * fps - r["a"]) / fps)
                out_words.append({"w": w["w"], "s": round(s0, 3), "e": round(max(e0, s0 + 0.04), 3)})
    out_words.sort(key=lambda w: w["s"])
    if transcript_out:
        segs, cur = [], []
        for w in out_words:
            cur.append(w)
            if re.search(r"[.!?…]$", w["w"]):
                segs.append({"s": cur[0]["s"], "e": cur[-1]["e"], "text": " ".join(x["w"] for x in cur)})
                cur = []
        if cur:
            segs.append({"s": cur[0]["s"], "e": cur[-1]["e"], "text": " ".join(x["w"] for x in cur)})
        t = json.load(open(transcript))
        json.dump({"language": t.get("language"), "text": " ".join(w["w"] for w in out_words), "segments": segs, "words": out_words},
                  open(transcript_out, "w"), ensure_ascii=False)

    # pieces for the rest of the app (output seconds): kind / who per piece, the zoom level at its start
    app_shots = [{"s": round(p["o"] / fps, 3), "e": round((p["o"] + p["b"] - p["a"]) / fps, 3), "kind": shots[p["shot"]]["kind"],
                  "who": shots[p["shot"]].get("who"), "shot": p["shot"], "cold": p["cold"], "level": p["level"]} for p in pieces]
    # zoom keyframes per piece for CapCut ([t, scale], output seconds): its ends plus every zoom point inside it
    for sh_, p in zip(app_shots, pieces):
        if sh_["kind"] != "close":
            continue
        ts = {sh_["s"], round(max(sh_["s"], sh_["e"] - 0.04), 3)}
        ts |= {z[k] for z in zooms for k in ("t0", "t1", "t2", "t3") if sh_["s"] < z[k] < sh_["e"]}
        sh_["keys"] = [[t, round(scale_at(p, fps, round(t * fps), zooms), 4)] for t in sorted(ts)]
    json.dump({"source": {"w": W, "h": H, "fps": fps}, "start": start, "end": end, "f0": f0, "f1": f1,
               "duration": round(n_out / fps, 3), "source_duration": round(n / fps, 3), "out": {"w": OUT_W, "h": OUT_H},
               "logo": logo, "emphasis": emphasis, "cold_open": cold, "zooms": zooms, "shots": app_shots, "timeline": pieces,
               "src_shots": shots}, open(dest, "w"), indent=1)


# ---------------------------------------------------------------- rendering

def box_close(cx, cy, W, H, scale):
    ch = H / scale
    cw = ch * OUT_W / OUT_H
    x = min(max(cx * W - cw / 2, 0), W - cw)
    y = min(max(cy * H - ch * FACE_Y, 0), H - ch)
    return (x, y, x + cw, y + ch)


def box_half(f, W, H):
    ch = min(max(f["h"] * H * 3.6, 400), H)
    cw = ch * OUT_W / (OUT_H / 2)
    if cw > W:
        cw, ch = W, W * (OUT_H / 2) / OUT_W
    x = min(max(f["x"] * W - cw / 2, 0), W - cw)
    y = min(max(f["y"] * H - ch * 0.47, 0), H - ch)  # room above the head
    return (x, y, x + cw, y + ch)


def audio_filter(pieces, f0, fps):
    """The audio of every run of pieces that is continuous in the source, with 8 ms fades at each join."""
    runs = []
    for p in pieces:
        if runs and runs[-1][1] == p["a"] and runs[-1][2] == p["cold"]:
            runs[-1][1] = p["b"]
        else:
            runs.append([p["a"], p["b"], p["cold"]])
    parts = []
    for i, (a, b, _) in enumerate(runs):
        s, e = (f0 + a) / fps, (f0 + b) / fps
        parts.append(f"[1:a]atrim=start={s:.4f}:end={e:.4f},asetpts=PTS-STARTPTS,afade=t=in:d=0.008,afade=t=out:st={max(0, e - s - 0.008):.4f}:d=0.008[a{i}]")
    parts.append("".join(f"[a{i}]" for i in range(len(runs))) + f"concat=n={len(runs)}:v=0:a=1[aout]")
    return ";".join(parts)


def encoder(dest, fps, raw, afilter):
    return subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{OUT_W}x{OUT_H}", "-r", str(fps),
                             "-i", "-", "-i", raw, "-filter_complex", afilter, "-map", "0:v", "-map", "[aout]",
                             "-c:v", "h264_videotoolbox", "-b:v", "14M", "-pix_fmt", "yuv420p",
                             # YouTube's footage is BT.709 TV range; say so, or every later step guesses (and the final differs)
                             "-color_range", "tv", "-colorspace", "bt709", "-color_trc", "bt709", "-color_primaries", "bt709",
                             "-c:a", "aac", "-b:a", "192k",
                             "-movflags", "+faststart", dest], stdin=subprocess.PIPE)


class Frames:
    """Source frames in any order: reads forward on one decoder and starts a new one when the timeline jumps back."""
    def __init__(self, raw, f0, f1, W, H, logo=None):
        self.raw, self.f0, self.f1, self.size, self.dec, self.pos = raw, f0, f1, W * H * 3, None, None
        lx, ly, lw, lh = logo or [round(v * W / 1920) for v in LOGO]
        self.logo = f"delogo=x={lx}:y={ly}:w={lw}:h={lh}"
        self.W, self.H = W, H

    def get(self, f):
        if self.dec is None or f < self.pos:
            self.close()
            self.dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", self.raw, "-an", "-vf", f"{trim(self.f0 + f, self.f1)},{self.logo}",
                                         "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            self.pos, self.buf = f, None
        while self.pos <= f:
            self.buf = self.dec.stdout.read(self.size)
            self.pos += 1
        return Image.frombuffer("RGB", (self.W, self.H), self.buf, "raw", "RGB", 0, 1)

    def close(self):
        if self.dec:
            self.dec.stdout.close()
            self.dec.kill()
            self.dec.wait()
            self.dec = None


def render(raw, edit_path, dest, base=None):
    p = json.load(open(edit_path))
    W, H, fps = p["source"]["w"], p["source"]["h"], p["source"]["fps"]
    pieces, shots, halves = p["timeline"], p["src_shots"], p.get("halves", [])
    afilter = audio_filter(pieces, p["f0"], fps)
    outs = [(encoder(dest, fps, raw, afilter), True)] + ([(encoder(base, fps, raw, afilter), False)] if base else [])
    src = Frames(raw, p["f0"], p["f1"], W, H, p.get("logo"))
    for pc in pieces:
        s = shots[pc["shot"]]
        for f in range(pc["a"], pc["b"]):
            k = pc["o"] + f - pc["a"]
            t = k / fps
            img = src.get(f)
            half = next((h for h in halves if h["s"] <= t < h["e"]), None)
            frames = {}
            for proc, zoomed in outs:
                scale = scale_at(pc, fps, k, p["zooms"]) if zoomed and s["kind"] == "close" and not half else 1.0
                if scale not in frames:
                    if half and s["kind"] != "wide":
                        # the speaker moves into the free half; the graphic covers the other one
                        cx, cy = s["path"][min(f - s["s"], len(s["path"]) - 1)] if s["kind"] == "close" else (0.5, 0.4)
                        out = Image.new("RGB", (OUT_W, OUT_H))
                        out.paste(img.resize((OUT_W, OUT_H // 2), Image.Resampling.LANCZOS, box=box_half({"x": cx, "y": cy, "h": s.get("face_h", 0.25)}, W, H)),
                                  (0, OUT_H // 2 if half["place"] == "top" else 0))
                    elif s["kind"] == "wide":
                        a, b = s["faces"][:2]
                        out = Image.new("RGB", (OUT_W, OUT_H))
                        out.paste(img.resize((OUT_W, OUT_H // 2), Image.Resampling.LANCZOS, box=box_half(a, W, H)), (0, 0))
                        out.paste(img.resize((OUT_W, OUT_H // 2), Image.Resampling.LANCZOS, box=box_half(b, W, H)), (0, OUT_H // 2))
                    else:
                        cx, cy = s["path"][min(f - s["s"], len(s["path"]) - 1)] if s["kind"] == "close" else (0.5, 0.4)
                        out = img.resize((OUT_W, OUT_H), Image.Resampling.LANCZOS, box=box_close(cx, cy, W, H, scale))
                    frames[scale] = out.tobytes()
                proc.stdin.write(frames[scale])
    src.close()
    for proc, _ in outs:
        proc.stdin.close()
        if proc.wait() != 0:
            raise RuntimeError(f"ffmpeg encode failed for {dest}")


if __name__ == "__main__":
    if sys.argv[1] == "locate":
        print(json.dumps(locate(sys.argv[2], sys.argv[3], float(sys.argv[4]))))
    elif sys.argv[1] == "plan":
        a = sys.argv
        opt = lambda k: a[a.index(k) + 1] if k in a else None
        plan(a[2], a[3], float(a[4]), float(a[5]), a[6], opt("--emphasis"), opt("--transcript-out"))
    elif sys.argv[1] == "render":
        render(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[sys.argv.index("--base") + 1] if "--base" in sys.argv else None)
