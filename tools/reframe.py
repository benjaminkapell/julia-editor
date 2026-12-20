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
graphic takes a true half of the screen and never covers the face. Zooms run there too, held back so the face stays whole.
Rendering is frame by frame with sub-pixel crop boxes (Pillow), because ffmpeg's crop/zoompan snap to whole
pixels and make slow moves shimmer. --base also writes the same framing without zooms (for CapCut, which
gets the zooms as keyframes). The burned-in "Behind The Athletes" logo is blanked before cropping.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
from difflib import SequenceMatcher
from pathlib import Path

import Quartz
import Vision
from Foundation import NSURL
from PIL import Image, ImageEnhance, ImageFilter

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
# zoom profiles (Ben, 2026-10-22: "the zooms are too weak"): normal = the values above; strong = clearly visible punch-ins
ZOOM_PROFILES = {
    "normal": {"zoom": ZOOM, "jump": JUMP_LEVEL, "creep": CREEP, "cold": COLD_LEVEL},
    "strong": {"zoom": {1: {"push": 0.7, "hold": 1.0, "out": 0.6, "scale": 1.25}, 2: {"push": 0.22, "hold": 1.2, "out": 0.45, "scale": 1.4}},
               "jump": 1.18, "creep": 0.07, "cold": 1.2},
    # none (Ben, 2026-11-30, style samples for Julia): a still camera, no punch-ins, no creep; jump cuts stay visible
    "none": {"zoom": {1: {"push": 0.9, "hold": 1.0, "out": 0.8, "scale": 1.0}, 2: {"push": 0.28, "hold": 1.2, "out": 0.55, "scale": 1.0}},
             "jump": 1.0, "creep": 0.0, "cold": 1.0},
}


def use_zoom(name):
    """Switch this run to a zoom profile (plan: from --zoom, render: from edit.json "zoom_profile").
    strong is the default since Ben saw both side by side (2026-10-22)."""
    global ZOOM, JUMP_LEVEL, CREEP, COLD_LEVEL
    name = name if name in ZOOM_PROFILES else "strong"
    z = ZOOM_PROFILES[name]
    ZOOM, JUMP_LEVEL, CREEP, COLD_LEVEL = z["zoom"], z["jump"], z["creep"], z["cold"]
    return name
LOGO = (1590, 100, 200, 125)  # x, y, w, h in a 1920x1080 frame: fallback; each clip finds its own (find_logo)


def sh(*args) -> str:
    return subprocess.run(args, check=True, capture_output=True, text=True).stdout


def probe(path):
    j = json.loads(sh("ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", path))
    v = next(s for s in j["streams"] if s["codec_type"] == "video")
    n, d = map(int, (v.get("avg_frame_rate") or "25/1").split("/"))
    fps = n / d if d else 25
    # frames of picture: the sound can run a little longer than the picture (Ben, 2026-10-22: a clip ending 0.3 s after
    # the last frame crashed the renderer), so the picture's own length counts
    frames = int(v.get("nb_frames") or 0) or int(float(v.get("duration") or j["format"]["duration"]) * fps)
    return {"w": v["width"], "h": v["height"], "fps": fps, "duration": float(j["format"]["duration"]), "frames": frames}


def trim(f0, f1):
    return f"trim=start_frame={f0}:end_frame={f1},setpts=PTS-STARTPTS"


def find_logo(images, W, H):
    """Where this episode's burned-in "Behind The Athletes" sits (it differs a little per episode: 1540..1831 x 73..243 in
    the Kemme episode, so a fixed box left its edges). Text recognition on a few frames, top-right words only."""
    boxes = []
    for img in images:
        req = Vision.VNRecognizeTextRequest.alloc().init()
        req.setRecognitionLevel_(0)  # accurate: the fast level missed the logo in the Nils Petersen episode
        Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(img, {}).performRequests_error_([req], None)
        for r in req.results() or []:
            word = r.topCandidates_(1)[0].string().strip().lower()
            b = r.boundingBox()
            x, y = b.origin.x, 1 - b.origin.y - b.size.height
            # the first letters are green and often not read ("ehind", "he", "thletes")
            if (word in ("behind", "the", "he", "athletes", "behind the athletes") or "hind" in word or "hlete" in word) and x > 0.6 and y < 0.35:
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


def talker_segments(mouth, gk, hk, n, every, min_len):
    """Who talks when, in a side-by-side shot of n frames: [(a, b, side)]. Talking = the mouth moving (spread of its
    openness over about a second); the host gets the picture only while his mouth clearly moves more than the guest's,
    for at least 3 samples (0.6 s); every segment lasts at least min_len frames (no flicker)."""
    frames = sorted(set(mouth.get(gk, {})) | set(mouth.get(hk, {})))
    if not frames:
        return [(0, n, gk)]
    def act(side, i):
        win = [mouth.get(side, {}).get(f) for f in frames[max(0, i - 2):i + 3]]
        win = [v for v in win if v is not None]
        return (max(win) - min(win)) if len(win) >= 2 else 0.0
    # symmetric: whoever's mouth clearly moves more; unclear (both quiet, both moving): no vote, the picture stays
    raw = [hk if act(hk, i) > 1.5 * act(gk, i) + 0.004 else gk if act(gk, i) > 1.5 * act(hk, i) + 0.004 else None for i in range(len(frames))]
    if os.environ.get("REFRAME_DEBUG"):
        print("talkers:", [(f, round(act(gk, i), 3), round(act(hk, i), 3), r) for i, (f, r) in enumerate(zip(frames, raw))], file=sys.stderr)
    first = next((w for w in raw if w), gk)  # who talks first in the shot, else the guest
    segs, cur, start = [], first, 0
    for i, who in enumerate(raw):
        if who and who != cur and raw[i:i + 3] == [who] * 3:
            segs.append((start, frames[i], cur))
            cur, start = who, frames[i]
    segs.append((start, n, cur))
    merged = []
    for a, b, k in segs:  # too short: it joins the one before
        if merged and (b - a < min_len or merged[-1][2] == k):
            merged[-1] = (merged[-1][0], b, merged[-1][2])
        else:
            merged.append((a, b, k))
    if len(merged) > 1 and merged[0][1] - merged[0][0] < min_len:
        merged[1] = (0, merged[1][1], merged[1][2]); merged.pop(0)
    return merged


SEAM_MIN = 3.0  # how much harder the middle column edge is than the edges next to it (webcams side by side)


def seam(path):
    """How hard the vertical edge exactly in the middle of the picture is, compared with the columns around it: two webcam
    pictures side by side meet there; one continuous camera picture has nothing special in its middle."""
    import numpy as np
    from PIL import Image as PImage
    g = np.asarray(PImage.open(path).convert("L"), dtype=np.float32)
    w = g.shape[1]
    col = lambda x: np.abs(g[:, x + 1] - g[:, x]).mean()
    mid = max(col(x) for x in range(w // 2 - 3, w // 2 + 2))
    around = np.median([col(x) for x in list(range(w // 2 - 60, w // 2 - 10)) + list(range(w // 2 + 10, w // 2 + 60))])
    return float(mid / max(around, 0.5))


def mouths(img, fs):
    """How open each face's mouth is (inner lips, share of the face height), as f["mouth"]: its movement over a second
    tells who is talking in a remote interview with both webcams side by side."""
    req = Vision.VNDetectFaceLandmarksRequest.alloc().init()
    Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(img, {}).performRequests_error_([req], None)
    for r in req.results() or []:
        b = r.boundingBox()
        lips = r.landmarks().innerLips() if r.landmarks() else None
        if lips is None or not lips.pointCount():
            continue
        pts = lips.normalizedPoints()
        ys = [pts[i].y for i in range(lips.pointCount())]
        cx = b.origin.x + b.size.width / 2
        f = min(fs, key=lambda f: abs(f["x"] - cx))
        if abs(f["x"] - cx) < 0.08:
            f["mouth"] = max(ys) - min(ys)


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


def locate(transcript, hook, length, exact=False):
    """Where the hook sentence starts in this file, and the sentence end closest to start + length
    (26-50 s of source, so about 25-45 s once pauses are cut). The section download's own start is only roughly right.
    exact: a moment picked by hand to its punchline (Ben, 2026-10-24: the Beate Wagner clips lost theirs to the 46 s
    cap): its own length counts, only the nearest sentence end is looked for."""
    # fillers ("äh", written down since 2026-10-22) don't count: the hook comes from YouTube's captions, which have none
    words = [w for w in json.load(open(transcript)).get("words", []) if re.sub(r"[^\wäöüß]", "", w["w"].lower()) not in FILLERS]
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
    if exact:
        ends = [w["e"] for w in words[best_i:] if re.search(r"[.!?…]$", w["w"]) and abs(w["e"] - start - length) <= 4]
        # the last sentence that ends by the chosen end (the punchline), not the next one starting after it
        within = [e for e in ends if e - start <= length + 0.5]
        end = max(within) if within else min(ends, key=lambda e: abs(e - start - length)) if ends else start + length
    else:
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
    """Silent stretches (clip seconds) in the source between a and b: -32 dB for at least 0.18 s, or lower when the
    speech itself is quiet (Julia Editor, 2026-11-18: her lapel mic at -36.7 LUFS put quiet syllables under -32 dB and
    the pause cut took "Eltern" out of a sentence): 26 dB under the loud part of the speech, never above -32 dB."""
    import numpy as np
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{a:.3f}", "-to", f"{b:.3f}", "-i", path, "-vn", "-ac", "1", "-ar", "16000",
                          "-f", "f32le", "-"], capture_output=True).stdout
    x = np.frombuffer(pcm, np.float32)
    noise = -32.0
    if len(x) > 16000:
        db = np.array([20 * np.log10(np.sqrt(np.mean(x[i:i + 160] ** 2)) + 1e-9) for i in range(0, len(x) - 160, 160)])
        noise = min(-32.0, float(np.percentile(db, 90)) - 26)
    out = subprocess.run(["ffmpeg", "-v", "info", "-ss", f"{a:.3f}", "-to", f"{b:.3f}", "-i", path, "-vn", "-af",
                          f"silencedetect=noise={noise:.1f}dB:d=0.18", "-f", "null", "-"], capture_output=True, text=True).stderr
    st = [float(x) for x in re.findall(r"silence_start: (-?[0-9.]+)", out)]
    en = [float(x) for x in re.findall(r"silence_end: ([0-9.]+)", out)]
    return [(max(0.0, s0), e0) for s0, e0 in zip(st, en + [b - a] * (len(st) - len(en)))]


def land(path, e, after):
    """Where a cut after a word that Whisper ends at e (source seconds) should fall: in the silence after it.
    Whisper's word ends are off by up to 0.1 s, and a cut there clipped the end of "weitergegeben" (Ben, 2026-10-24).
    One short word run straight on ("… weitergegeben so.") stays with it. None: no silence close by (a longer word follows)."""
    import numpy as np
    a = max(0.0, e - 0.05)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{a:.3f}", "-to", f"{e + 0.9:.3f}", "-i", path, "-vn", "-ac", "1", "-ar", "16000",
                          "-f", "f32le", "-"], capture_output=True).stdout
    x = np.frombuffer(raw, np.float32)
    if len(x) < 1600:
        return None
    db = np.array([20 * np.log10(np.sqrt(np.mean(x[i:i + 160] ** 2)) + 1e-9) for i in range(0, len(x) - 160, 160)])
    # silence: well under the speech around it, or at the room's own noise (whichever is louder), never above -32 dB
    thr = min(-32.0, max(float(db.max()) - 28, float(np.percentile(db, 10)) + 8))
    for i in range(max(0, round((e - 0.03 - a) * 100)), len(db) - 8):
        if (db[i:i + 8] < thr).all():
            t = a + i / 100
            # words said before the silence (Whisper starts a word early, so its middle counts, not its start)
            between = [w for w in after if (w["s"] + w["e"]) / 2 < t and w["e"] > e + 0.02]
            if len(between) <= 1 and all(len(re.sub(r"[^\wäöüß]", "", w["w"])) <= 4 for w in between):
                return round(t + 0.04, 3)
            return None
    return None


def tighten(words, quiet, said=None, ends=None):
    """Whisper stretches words over the pause after them ("15" for a second, a "–" for 0.6 s), so captions hang on
    while the speaker is silent and the pause can't be cut. A word ends where silence starts and starts where it
    ends; tokens without letters or digits ("–") are no words. Clip seconds in, clip seconds out.
    ends(word, a, b) -> where Whisper, listening up close, hears that word end (a word drawn out: "me … GA", "meeega")."""
    joined = []
    for w in words:  # Whisper splits numbers: "2" + ".600" -> "2.600", "1" + ",5" -> "1,5"
        if joined and re.match(r"^[.,]\d", w["w"]) and re.search(r"\d$", joined[-1]["w"]):
            joined[-1] = {**joined[-1], "w": joined[-1]["w"] + w["w"], "e": w["e"]}
        else:
            joined.append(dict(w))
    # only the last word of a sentence is drawn out for emphasis ("… finde ich mega."); inside a sentence a long word is
    # Whisper stretching it over an "äh" (Beate Wagner's clip: 13 words would have brought "äh"s back, 2026-10-26)
    drawn = lambda w: bool(re.search(r"[.!?…]$", w["w"])) and re.sub(r"[^\wäöüß]", "", w["w"].lower()) not in FILLERS
    out = []
    real = [w for w in joined if re.search(r"\w", w["w"])]
    for i, w in enumerate(real):
        s0, e0 = w["s"], w["e"]
        nxt = real[i + 1]["s"] if i + 1 < len(real) else None
        inside = 0.0  # a pause the word was spoken across: it lengthens the word (the cap below)
        for a, b in quiet:
            # only a sliver of the word before a pause (under 0.1 s, the end of the word before): it starts after the
            # pause (Whisper started "Produkt" inside the pause after "irgendein", and the length cap below then ended
            # it before it was said, Ben 2026-10-22)
            if s0 < a < s0 + 0.1 and b < e0 - 0.1:
                s0 = b - 0.03
                continue
            # a silence ends the word unless the word goes on after it: a pause in the middle of a word is part of it
            # (Ben, 2026-10-21: "Club comm… itted" lost its second half), but Whisper also stretches a word over an
            # "äh" after a pause (Ben, 2026-10-22), so what comes after the pause is listened to
            if s0 + 0.08 < a < e0 and (b >= e0 - 0.05 or (said and not said(b, e0))):
                # one word drawn out across a short pause: "me … GA" (Maxi Arnold, Ben 2026-10-26: "Mega" was cut). The
                # "ga" alone is no word, so the check above cut it; but the word is only whole with it. An "äh" after a
                # complete word still goes: there the word is already whole before the pause.
                if b < e0 - 0.05 and b - a <= 0.6 and ends and drawn(w):
                    end = ends(w["w"], s0, e0)
                    if end is not None and end > b + 0.05:
                        inside += b - a
                        continue
                e0 = a + 0.04
            if a <= s0 < b < e0:
                s0 = b - 0.03
        # sound running on past Whisper's word end (the tail of the word): the word lasts until the silence after it
        if not any(a <= e0 < b for a, b in quiet):
            tail = min((a for a, b in quiet if a >= e0), default=None)
            if tail is not None and tail - e0 <= 0.35 and (nxt is None or tail <= nxt) and (tail - e0 < 0.15 or not said or said(e0, tail)):
                e0 = tail + 0.04
        if not re.search(r"\d", w["w"]):  # numbers are longer spoken than written ("15" = "fünfzehn"): no cap
            cap = s0 + 0.12 + 0.09 * len(w["w"]) + inside  # nobody says one word for two seconds
            # unless it is drawn out ("meeega", 0.86 s, Ben 2026-10-26): sound past the cap that only makes the word whole
            # stays (only asked when that part isn't silent: cutting silence loses nothing)
            if e0 > cap + 0.05 and not any(a <= cap + 0.05 and b >= e0 - 0.05 for a, b in quiet) and ends and drawn(w):
                end = ends(w["w"], s0, e0)
                if end is not None and end > cap + 0.05:
                    cap = min(e0, end + 0.04, cap + 0.4)
            e0 = min(e0, cap)
        out.append({**w, "s": round(s0, 3), "e": round(max(e0, s0 + 0.06), 3)})
    return out


FILLER_PROMPT = "Ähm, also, äh, ich meine, ähm, ja. Äh, hm."
NOT_WORDS = FILLERS | {"hm", "mm", "mmh", "ah", "oh", "um", "uh", "m", "ä"}


def _listen(path, a, b, prompt=None, words=False):
    import mlx_whisper  # loaded on first use
    with tempfile.TemporaryDirectory() as tmp:
        wav = str(Path(tmp) / "s.wav")
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", f"{max(0.0, a):.3f}", "-to", f"{b:.3f}", "-i", path,
                        "-vn", "-ac", "1", "-ar", "16000", wav], check=True)
        return mlx_whisper.transcribe(wav, path_or_hf_repo="mlx-community/whisper-large-v3-turbo", language="de", initial_prompt=prompt,
                                      word_timestamps=words, condition_on_previous_text=False, temperature=0.0, verbose=None)


def _real(text):
    return {x for x in (re.sub(r"[^\wäöüß]", "", w.lower()) for w in text.split()) if x and x not in NOT_WORDS}


def said(path, a, b, pad=0.04):
    """Does a short stretch of the source (source seconds) hold a real word, not a breath or "äh"? Whisper listens three
    times: plainly, told to write fillers down, and with a second of context; only a word heard every time counts. On an "äh" Whisper invents words
    ("Ja.", "Das war's", "Well"), but never the same one twice. The pad is small, so neighbouring words don't count."""
    plain = _listen(path, a - pad, b + pad).get("text", "")
    if re.search(r"untertitel|amara|zdf|swr", plain, re.I) or not _real(plain):
        return False
    heard = _real(plain)
    if not _agree(heard, _real(_listen(path, a - pad, b + pad, FILLER_PROMPT).get("text", ""))):
        return False
    # and it is there when Whisper hears it in context (a second either side): on a breath it can invent the same word
    # twice ("Okay." between "Wohin?" and "In so eine"), but not in the sentence around it
    return _agree(heard, _real(_listen(path, a - 1.0, b + 1.0).get("text", "")))


def word_end(path, word, a, b):
    """Where this word really ends (source seconds), heard up close from a to b with fillers written down and word times;
    None if Whisper doesn't hear the whole word there ("me" isn't "mega") or an "äh" follows it (Whisper had stretched
    "Sohn" over "äh, dass", 2026-10-26: the word's own end, not the end of what it was stretched over)."""
    from difflib import SequenceMatcher
    k = re.sub(r"[^\wäöüß]", "", word.lower())
    r = _listen(path, a - 0.5, b + 0.1, FILLER_PROMPT, words=True)
    toks = [(re.sub(r"[^\wäöüß]", "", w["word"].lower()), a - 0.5 + float(w["start"]), a - 0.5 + float(w["end"]))
            for seg in r.get("segments", []) for w in seg.get("words", [])]
    hits = [i for i, (t, s0, e0) in enumerate(toks) if k and t and SequenceMatcher(None, k, t).ratio() >= 0.8 and s0 >= a - 0.25]
    if not hits:
        return None
    i = hits[-1]
    if any(t in FILLERS for t, _, _ in toks[i + 1:]):
        return None
    return toks[i][2]


def _agree(xs, ys):
    """The same word heard twice, allowing for spelling ("Produkte" / "product")."""
    from difflib import SequenceMatcher
    return any(x[:3] == y[:3] or SequenceMatcher(None, x, y).ratio() >= 0.6 for x in xs for y in ys)


def fillers_inside(path, a, b):
    """The "äh"s inside one stretch of the source (source seconds), heard up close with the filler prompt and word times:
    [(s, e)] in source seconds."""
    r = _listen(path, a, b, FILLER_PROMPT, words=True)
    toks = [(re.sub(r"[^\wäöüß]", "", w["word"].lower()), a + float(w["start"]), a + float(w["end"])) for seg in r.get("segments", []) for w in seg.get("words", [])]
    return [(s0, e0) for t, s0, e0 in toks if t in FILLERS and e0 - s0 >= 0.06]


def keep_spans(words, dur, quiet=(), said=None, keep=()):
    """Speech spans (clip seconds) without fillers and long pauses. Safety net (Ben, 2026-10-21: never cut anything
    that is said): a gap is cut unless something said is in it. Each audible bit of a gap (outside silences()) is
    checked with said(a, b) -> bool: a real word stays, a filler Whisper didn't write down or a breath goes.
    keep: stretches (clip seconds) the word check heard a word in after an earlier cut: their sound stays without asking."""
    # a stumble the cut switch took out (w["drop"]) counts as a filler: the listening below mustn't bring it back
    is_filler = lambda w: re.sub(r"[^\wäöüß]", "", w["w"].lower()) in FILLERS or w.get("drop")
    fillers = [w for w in words if is_filler(w)]
    spans = []
    for i, w in enumerate(words):
        if is_filler(w):
            continue
        a, b = max(0.0, w["s"] - PAD_IN), min(dur, w["e"] + PAD_OUT)
        # a word Whisper gave no length right after a filler it stretched over it ("ähm" 14.16-14.38, "ging" 14.38-14.38:
        # the word was said inside the "ähm"'s time and got cut with it, Ben 2026-10-24): it starts back in there
        p = words[i - 1] if i else None
        if p is not None and is_filler(p) and w["e"] - w["s"] <= 0.07 and p["e"] >= w["s"] - 0.03:
            a = max(0.0, p["s"], w["s"] - 0.45)
        if spans and a - spans[-1][1] <= GAP_KEEP:
            spans[-1][1] = max(spans[-1][1], b)
        else:
            spans.append([a, b])

    # sound the word timings missed (a word Whisper started late, the second half of a word with a pause in it):
    # every gap the cut would take out is listened to on its own, each audible bit in it separately; a bit stays only
    # if Whisper hears a real word in it. Fillers Whisper didn't write down ("ähm", "mhm") and breaths stay cut
    # (Ben, 2026-10-22: keeping whole stretches of sound let the "ähm"s back in).
    if quiet or keep:  # keep counts even where no silence was found (Julia Editor 2026-11-18: the "Ja," the word check put back stayed cut)
        spans.sort()
        extra = []
        for (_, a), (b, _) in zip(spans, spans[1:]):
            if b - a <= GAP_KEEP:
                continue
            bits, t = [], a
            for x, y in sorted(quiet):
                if y <= a or x >= b:
                    continue
                if x - t >= 0.12 or (x - t >= 0.03 and any(p < x and q > t for p, q in keep)):
                    bits.append([t, min(x, b)])
                t = max(t, y)
            if b - t >= 0.12 or (b - t >= 0.03 and any(p < b and q > t for p, q in keep)):
                bits.append([t, b])
            for f in fillers:  # an "äh" in the transcript stays cut
                bits = [piece for x, y in bits for piece in ([[x, y]] if f["e"] <= x or f["s"] >= y else [[x, f["s"]], [f["e"], y]])]
            for x, y in bits:
                # a short word right after a pause (0.1-0.3 s: "Spieler", "bei") is where said() mishears; the word
                # check, which hears the whole gap, found it (Ben's Burkhardt shorts, 2026-10-27): it stays
                forced = any(p < y and q > x for p, q in keep)
                if (forced and y - x >= 0.03) or (y - x >= 0.12 and (not said or said(x, y))):
                    print(f"reframe: kept a word outside the word timings ({x:.2f}-{y:.2f} s)", file=sys.stderr)
                    extra.append([max(0.0, x - PAD_IN), min(dur, y + PAD_OUT)])
        spans = sorted(spans + extra)
    kept = []
    for a, b in spans:
        if kept and a - kept[-1][1] <= GAP_KEEP:
            kept[-1][1] = max(kept[-1][1], b)
        else:
            kept.append([a, b])
    return kept


def settle(spans, words, path, a, b):
    """No cut goes through sound (Julia Editor, 2026-12-20: in Fabian Baumann's testimonial "Peers", "eine", "auch" and
    "das" came out chopped, Ben: "wenn es schon zusammengeschnitten ist, dann muss es auch wirklich perfekt sein").
    Whisper's word times are rough, so a cut edge can sit in the middle of a word. Each edge of each cut is moved INTO
    the cut (never taking out more) until the sound there is quiet (12 dB under the loud part of the speech, 20 ms);
    a cut with no quiet in it, or under 0.1 s of it, is not made. Only a cut around an "äh" Whisper wrote down may stay
    as it is when the "äh" runs straight into the words. The clip's first and last word get their whole sound too."""
    import numpy as np
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{a:.3f}", "-to", f"{b:.3f}", "-i", path, "-vn", "-ac", "1", "-ar", "16000",
                          "-f", "f32le", "-"], capture_output=True).stdout
    x = np.frombuffer(pcm, np.float32)
    if len(x) < 16000 or not spans:
        return spans
    db = np.array([20 * np.log10(np.sqrt(np.mean(x[i:i + 160] ** 2)) + 1e-9) for i in range(0, len(x) - 160, 160)])
    thr = float(np.percentile(db, 90)) - 12
    q = lambda i: 0 <= i < len(db) - 1 and db[i] < thr and db[i + 1] < thr
    fill = [w for w in words if re.sub(r"[^\wäöüß]", "", w["w"].lower()) in FILLERS or w.get("drop")]
    spans = sorted([list(sp) for sp in spans])
    out = [spans[0]]
    for a2, b2 in spans[1:]:
        b1 = out[-1][1]
        i0, j0 = round(b1 * 100), round(a2 * 100)
        i, j = i0, j0
        while i < j and not q(i):
            i += 1
        while j > i and not q(j - 2):
            j -= 1
        if j - i < 10:
            if any(f["s"] < a2 and f["e"] > b1 for f in fill):
                out.append([a2, b2])  # an "äh" glued to the words: the cut stays where it was
                continue
            print(f"reframe: no cut through sound ({b1:.2f}-{a2:.2f} s stays in)", file=sys.stderr)
            out[-1][1] = b2
            continue
        if i != i0 or j != j0:
            print(f"reframe: cut moved into the silence ({b1:.2f}-{a2:.2f} -> {i / 100:.2f}-{j / 100:.2f} s)", file=sys.stderr)
        out[-1][1] = b1 if i == i0 else i / 100 + 0.02
        out.append([a2 if j == j0 else j / 100 - 0.02, b2])
    # the first word's start and the last word's end: out to the silence around them (at most 0.25 s / 0.4 s)
    i = i0 = round(out[0][0] * 100)
    while i > 0 and i0 - i < 25 and not q(i - 2):
        i -= 1
    if i != i0 and (q(i - 2) or i == 0):
        out[0][0] = max(0.0, i / 100 - 0.02)
    j = j0 = round(out[-1][1] * 100)
    while j < len(db) - 2 and j - j0 < 40 and not q(j):
        j += 1
    if j != j0 and q(j):
        out[-1][1] = j / 100 + 0.02
    return out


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
        if z["scale"] <= 1.0:
            continue  # zoom profile "none": no punch-ins at all (and no zoom sound cues)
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


def plan(raw, transcript, start, end, dest, emphasis_path=None, transcript_out=None, drop_path=None, keep_path=None, burned=False, no_logo=False):
    info = probe(raw)
    fps, W, H = info["fps"], info["w"], info["h"]
    # the clip ends in the pause after its last word, not on Whisper's rough word end (land)
    all_words = [w for w in json.load(open(transcript)).get("words", []) if re.search(r"\w", w["w"])]
    last = [w for w in all_words if start < w["e"] <= end + 0.05 and w["e"] >= end - 0.6]
    if last:
        landed = land(raw, last[-1]["e"], [w for w in all_words if w["s"] >= last[-1]["e"] - 0.05])
        if landed and landed > end:
            print(f"reframe: the clip ends at {landed:.2f} s, after its last word (was {end:.2f})", file=sys.stderr)
            end = min(landed, info["frames"] / fps)
    f0, f1 = round(start * fps), min(round(end * fps), info["frames"])  # never past the last frame of picture
    n = f1 - f0
    min_shot = round(MIN_SHOT * fps)
    # every camera cut counts, also one right at the start or end of the clip (Ben, 2026-10-22: a cut to the wide shot
    # 0.4 s before the end was dropped, so the close-up crop showed legs and the sofa); short shots are handled below
    bounds = [0] + [c for c in cut_frames(raw, f0, f1, fps) if 2 < c < n - 2] + [n]
    every = max(1, round(SAMPLE_EVERY * fps))

    # face samples: one decode of the clip, every few frames
    with tempfile.TemporaryDirectory() as tmp:
        sh("ffmpeg", "-v", "error", "-i", raw, "-an", "-vf", f"{trim(f0, f1)},select='not(mod(n\\,{every}))',scale=960:-2",
           "-vsync", "vfr", "-q:v", "3", f"{tmp}/s_%05d.jpg")
        samples, first, seams, texts = {}, [], {}, []
        for i, p in enumerate(sorted(Path(tmp).glob("s_*.jpg"))):
            img = load(p)
            if i % 10 == 0 and len(first) < 4:
                first.append(img)
            fs = faces(img)
            for f in fs:
                f["colour"] = torso_colour(img, f)
            if len(fs) >= 2:
                mouths(img, fs)  # side-by-side webcams: who is talking (below)
                seams[i * every] = seam(p)
            samples[i * every] = fs
            if burned and i % 5 == 0:
                texts.extend(caption_boxes(str(p)))

    # the episode's logo, in source pixels (the samples are 960 wide)
    # no_logo: footage that never had the BTA logo (another brand, lib/brands.mjs): [] = nothing to take out
    logo = [] if no_logo else find_logo(first, W, H)
    band = caption_band(texts) if burned else None
    if burned:
        print(f"reframe: burned-in captions at {band}", file=sys.stderr)

    # the face pattern of a stretch: how many big faces (a close-up has one) and where the biggest one is
    def look(a, b):
        fs = [fs for f, fs in samples.items() if a <= f < b]
        if not fs:
            return None
        big = sorted(sum(1 for f in x if f["h"] > 0.17) for x in fs)[len(fs) // 2]
        tops = [max(x, key=lambda f: f["h"]) for x in fs if x]
        if not tops:
            return {"big": big, "n": 0}
        m = tops[len(tops) // 2]
        return {"big": big, "n": sorted(len(x) for x in fs)[len(fs) // 2], "x": m["x"], "y": m["y"], "h": m["h"]}

    def same_camera(p, q):
        if not p or not q:
            return True  # nothing to compare: treat a short stretch as a false alarm
        if p["big"] != q["big"] or (p["n"] == 0) != (q["n"] == 0):
            return False
        return p["n"] == 0 or (abs(p["x"] - q["x"]) < 0.12 and abs(p["y"] - q["y"]) < 0.12 and 0.6 < p["h"] / max(q["h"], 1e-6) < 1.6)

    # a stretch shorter than MIN_SHOT joins the shot before only if it shows the same camera (a flash, a false
    # detection); a real camera change keeps its own framing
    shots = []
    for s, e in zip(bounds, bounds[1:]):
        if shots and e - s < min_shot and same_camera(look(max(shots[-1]["s"], s - 3 * every), s), look(s, e)):
            shots[-1]["e"] = e
            continue
        shots.append({"s": s, "e": e})
    # remote interviews switch between one webcam full screen and two side by side, often with no hard cut (Ben,
    # 2026-10-22: the camera then slid from Nils Petersen to Mark): a change between "one face" and "two faces side by
    # side" that lasts 3+ samples starts a new shot too
    def tiled(fs, f=None):
        """Two webcams side by side: two faces of about the same size left and right, and a hard vertical edge in the
        middle where the two pictures meet (a studio wide shot of two people at one table has none: Mahé, 2026-10-22)."""
        big = [x for x in fs if x["h"] > 0.12]
        pair = any(a["x"] < 0.45 and b["x"] > 0.55 and 0.55 < a["h"] / b["h"] < 1.8 for a in big for b in big)  # x, y: face centres
        return pair and (f is None or seams.get(f, 0) >= SEAM_MIN)
    # a remote interview (two webcams side by side somewhere in the clip): the source also switches between the two
    # webcams full screen without a hard cut; in a studio clip a person change without a cut is just someone leaning
    # into a close-up, so there only layout changes count
    remote = any(tiled(fs, f) for f, fs in samples.items())
    split = []
    for one in shots:
        fr = sorted(f for f in samples if one["s"] <= f < one["e"])
        # the layout, and in a one-face picture whose face it is (shirt colour): the source can switch from the guest's
        # webcam to the host's without a hard cut either
        def who_col(fs):
            big = [f for f in fs if f["h"] > 0.12 and f.get("colour")]
            return max(big, key=lambda f: f["h"])["colour"] if big else None
        cols = {f: who_col(samples[f]) for f in fr}
        sig, people = [], []  # people: one shirt colour each; a colour near a known one is that person again
        for f in fr:
            t = tiled(samples[f], f)
            c = cols[f]
            if t or c is None or not remote:
                sig.append((t, sig[-1][1] if sig else 0))
                continue
            near = min(range(len(people)), key=lambda i: dist(c, people[i]), default=None)
            if near is None or dist(c, people[near]) > 60:
                people.append(c); near = len(people) - 1
            sig.append((t, near))
        cut, cur = [], sig[0] if sig else None
        for i in range(1, len(sig)):
            if sig[i] != cur and len(set(sig[i:i + 3])) == 1 and len(sig[i:i + 3]) == 3:
                cut.append(fr[i]); cur = sig[i]
        edges = [one["s"]] + [c for c in cut if one["s"] + min_shot <= c <= one["e"] - min_shot] + [one["e"]]
        split += [{"s": a, "e": b} for a, b in zip(edges, edges[1:])]
    if len(split) > len(shots):
        print(f"reframe: {len(split) - len(shots)} layout changes without a hard cut", file=sys.stderr)
    shots = split
    # a camera change in the last MIN_SHOT with nothing said after it: the clip ends before it (no split second of a
    # new shot at the very end); the frame where it ends is applied to the speech spans below
    end_at = None
    if len(shots) > 1 and shots[-1]["e"] - shots[-1]["s"] < min_shot:
        end_at = shots[-1]["s"]
    for shot in shots:
        mine = [(f, fs) for f, fs in samples.items() if shot["s"] <= f < shot["e"]]
        counts = sorted(len(fs) for _, fs in mine) or [0]
        typical = counts[len(counts) // 2]
        big = [ff for _, fs in mine for ff in fs if ff["h"] > 0.17]
        tiles = [fs for f, fs in mine if tiled(fs, f)]
        if mine and len(tiles) >= 0.6 * len(mine):
            # two webcams side by side: each side is its own close-up; which one to follow is decided once the guest
            # is known (below), and the crop never leaves that side's tile
            def side(fs, left):
                cand = [f for f in fs if f["h"] > 0.12 and ((f["x"] < 0.5) == left)]
                return max(cand, key=lambda f: f["h"]) if cand else None
            tracks, cols, hs, mouth = {}, {}, {}, {}
            for key, left in (("L", True), ("R", False)):
                tr = [(f - shot["s"], c["x"], c["y"], c) for f, fs in sorted(mine) if (c := side(fs, left))]
                tracks[key] = [(t[0], t[1], t[2]) for t in tr]
                mouth[key] = {t[0]: t[3]["mouth"] for t in tr if "mouth" in t[3]}
                cc = [t[3]["colour"] for t in tr if t[3].get("colour")]
                cols[key] = [sum(c[i] for c in cc) / len(cc) for i in range(3)] if cc else None
                hs[key] = sorted(t[3]["h"] for t in tr)[len(tr) // 2] if tr else 0.25
            shot.update(kind="close", tiles={"tracks": tracks, "colours": cols, "face_h": hs, "mouth": mouth})
            continue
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
    guest = host = None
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
    # side-by-side webcams also tell who talks how much: the guest is who talks most (the clip is about them), which beats
    # screen time when a clip has the host's long question in it; the single close-ups are then labelled by shirt colour
    talk = {}
    for s in shots:
        tl = s.get("tiles")
        if not tl or not tl["colours"]["L"] or not tl["colours"]["R"]:
            continue
        for a, b, k in talker_segments(tl["mouth"], "R", "L", s["e"] - s["s"], every, round(1.0 * every / SAMPLE_EVERY)):
            col = tuple(round(c) for c in tl["colours"][k])
            same = next((c for c in talk if dist(c, col) < 40), None)  # one person, slightly different light
            talk[same or col] = talk.get(same or col, 0) + b - a
    if os.environ.get("REFRAME_DEBUG"):
        print("colours:", [(round(x["s"] / fps, 1), x["kind"], [round(c) for c in x["colour"]] if x.get("colour") else None,
                            {k: [round(c) for c in v] for k, v in x["tiles"]["colours"].items() if v} if x.get("tiles") else None) for x in shots], "talk:", talk, file=sys.stderr)
    if len(talk) >= 2 and sum(talk.values()) >= 2 * every / SAMPLE_EVERY:
        ranked = sorted(talk, key=lambda c: -talk[c])
        guest, host = list(ranked[0]), list(ranked[1])
        closes = closes or [None]  # the guest is known now
        for s in shots:
            if s["kind"] == "close" and s.get("colour"):
                s["who"] = "guest" if dist(s["colour"], guest) <= dist(s["colour"], host) else "host"
            elif s["kind"] == "wide" and all(f.get("colour") for f in s.get("faces", [])):
                s["faces"].sort(key=lambda f: dist(f["colour"], guest))
    # side-by-side webcams: follow the guest (Ben, 2026-10-22: keep the focus on Nils Petersen), the shirt colour of the
    # guest's own close-ups decides which side; no close-up to compare with: the side Mark isn't on (he sits left)
    # Ben, 2026-10-22: in remote interviews whoever is talking is in the picture; the guest when in doubt
    g = guest if closes else None
    out = []
    for s in shots:
        tl = s.pop("tiles", None)
        if not tl:
            out.append(s)
            continue
        cols = tl["colours"]
        gk = min(("L", "R"), key=lambda k: dist(cols[k], g) if cols[k] and g else (0 if k == "R" else 1))
        hk = "L" if gk == "R" else "R"
        for a, b, key in talker_segments(tl["mouth"], gk, hk, s["e"] - s["s"], every, round(1.0 * every / SAMPLE_EVERY)):
            src = tl["tracks"][key] or tl["tracks"][gk]
            track = [(f - a, x, y) for f, x, y in src if a <= f < b]
            if not track and src:  # no sample inside a short segment: the nearest one
                near = min(src, key=lambda t: abs(t[0] - a))
                track = [(0, near[1], near[2])]
            out.append({**s, "s": s["s"] + a, "e": s["s"] + b, "who": "guest" if key == gk else "host", "face_h": tl["face_h"][key],
                        "tile": [0.0, 0.5] if key == "L" else [0.5, 1.0],
                        "path": camera_path(track, b - a, every) if track else [[0.25 if key == "L" else 0.75, 0.4]]})
    shots = out
    for s in shots:
        s.pop("colour", None)
        for f in s.get("faces", []):
            f.pop("colour", None)

    # the new timeline: pauses and fillers out, the cold open first
    words = [{**w, "s": w["s"] - start, "e": w["e"] - start} for w in json.load(open(transcript)).get("words", [])
             if start <= w["s"] and (w["s"] + w["e"]) / 2 < end]  # Whisper starts the next word early: its middle must be inside
    # the stumbles the editor's cut switch takes out (tools/disfluency.py, Ben 2026-10-23): marked here, cut like fillers
    drops = json.load(open(drop_path)).get("drop", []) if drop_path and Path(drop_path).exists() else []
    key = lambda x: re.sub(r"[^\wäöüß]", "", x.lower())
    for w in words:
        if any(abs(w["s"] + start - d["s"]) < 0.03 and key(w["w"]) == key(d["w"]) for d in drops):
            w["drop"] = True
    quiet = silences(raw, start, end)
    heard = lambda a, b: said(raw, start + a, start + b)
    words = tighten(words, quiet, heard, lambda wd, a, b: (lambda x: None if x is None else x - start)(word_end(raw, wd, start + a, start + b)))
    # a word much longer than it should be, or with a pause inside, often hides an "äh" Whisper stretched it over
    # ("irgendein … äh, äh, Produkt" came out as one long "Produkt"): heard up close, its fillers are cut out below
    holes = []
    for w in words:
        if re.sub(r"[^\wäöüß]", "", w["w"].lower()) in FILLERS or w.get("drop"):
            continue
        if len(re.sub(r"[^\wäöüß]", "", w["w"])) <= 3 or re.search(r"\d", w["w"]):
            continue  # a drawn-out "in…", "so…" is a hesitation, not a hidden "äh"; numbers are long spoken
        long = w["e"] - w["s"] > 0.15 + 0.06 * len(w["w"])  # German: about 0.06 s a letter
        paused = any(w["s"] + 0.05 < x and y < w["e"] - 0.05 for x, y in quiet)
        if long or paused:
            # each one is cut only if no real word is heard in exactly that piece (Whisper's word times up close are
            # rough too: a hole once took the "Pro" of "Produkt" with it): rather an "äh" left in than half a word cut
            # an "äh" that would take most of the word is the word itself, misheard with the filler prompt (Julia Editor,
            # 2026-11-18: a drawn-out "Eltern" and "Männer" were cut out whole as "äh"): the word stays
            # (also several "äh"s in a row: "Eltern" was heard as three)
            span = w["e"] - w["s"]
            found = fillers_inside(raw, start + w["s"] - 0.05, start + w["e"] + 0.05)
            if sum(max(0.0, min(e0, start + w["e"]) - max(s0, start + w["s"])) for s0, e0 in found) < 0.5 * span:
                holes += [(s0 - start, e0 - start) for s0, e0 in found if not said(raw, s0, e0, pad=0.06)]
    # a dropped stumble between two kept words with a short pause either side would stay inside one span: cut it out
    # exactly, up to the words around it
    kept_w = [w for w in words if not w.get("drop") and re.sub(r"[^\wäöüß]", "", w["w"].lower()) not in FILLERS]
    for w in words:
        if w.get("drop"):
            x = max([w["s"]] + [k["e"] for k in kept_w if k["e"] <= w["s"] + 0.02])
            y = min([w["e"]] + [k["s"] for k in kept_w if k["s"] >= w["e"] - 0.02])
            if y - x >= 0.04:
                holes.append((x, y))
    if any(w.get("drop") for w in words):
        print("reframe: stumbles out: " + " ".join(w["w"] for w in words if w.get("drop")), file=sys.stderr)
    if holes:
        print("reframe: fillers inside words: " + ", ".join(f"{x:.2f}-{y:.2f}" for x, y in holes), file=sys.stderr)
    em = json.load(open(emphasis_path)) if emphasis_path and Path(emphasis_path).exists() else {}
    if isinstance(em, list):
        em = {"picks": em}
    emphasis = em.get("picks") or fallback_emphasis(words)
    cold = em.get("cold_open")
    if cold:  # the teaser too ends after its last word has died away, not on Whisper's word end
        inside = [w for w in all_words if start + cold["s"] < w["e"] <= start + cold["e"] + 0.02]
        nxt = [w for w in all_words if w["s"] >= inside[-1]["e"] - 0.05] if inside else []
        landed = inside and land(raw, inside[-1]["e"], nxt)
        # but never with the next word: the story repeats it right after ("eingeführt. Und | Und was ich", Julia Editor 2026-11-18)
        if landed and nxt and landed > nxt[0]["s"] + 0.03:
            landed = max(inside[-1]["e"] + 0.02, nxt[0]["s"] - 0.01)
        if landed and landed - start > cold["e"]:
            cold = {**cold, "e": round(min(landed - start, n / fps), 3)}
    keep = [(x - start, y - start) for x, y in json.load(open(keep_path)).get("keep", [])] if keep_path and Path(keep_path).exists() else []
    spans = keep_spans(words, n / fps, quiet, heard, keep) or [[0.0, n / fps]]  # no words found (silence, wrong section): keep it all
    if os.environ.get("REFRAME_DEBUG"):
        print("reframe debug: words", [(w["w"], w["s"], w["e"]) for w in words[:6]], "\nquiet", quiet[:4], "\nspans", spans[:4], "\nholes", holes, "\nkeep", keep, file=sys.stderr)
    holes = [(x, y) for x, y in holes if not any(p < y and q > x for p, q in keep)]  # the word check heard a word there
    for x, y in holes:  # the fillers heard inside words come out, also from the middle of a span
        spans = [piece for a, b in spans for piece in ([[a, b]] if y <= a or x >= b else [[a, x], [y, b]]) if piece[1] - piece[0] >= 0.04]
    spans = settle(spans, words, raw, start, end)
    if end_at is not None and not any(w["e"] > end_at / fps + 0.05 for w in words):
        cut_t = end_at / fps
        spans = [[a, min(b, cut_t)] for a, b in spans if a < cut_t - 0.05]
        shots = shots[:-1]
        shots[-1]["e"] = end_at
        print(f"reframe: the clip ends before the camera change at {cut_t:.2f} s (nothing is said after it)", file=sys.stderr)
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
    # a word whose start Whisper put a little into a cut pause, while the word itself is kept (Ben, 2026-10-23: "ich
    # wusste noch viel zu wenig" lost its "noch" in the captions, not in the sound): it belongs to the run most of it is in
    inside = lambda w, r: r["a"] / fps <= w["s"] + 0.02 < r["b"] / fps
    # (also when Whisper stretched it over an "äh" that was cut: "äh, äh, Produkt", "ähm Louis", Ferrari clip)
    over = lambda w, r: min(w["e"], r["b"] / fps) - max(w["s"], r["a"] / fps)
    def mostly(w, r):
        same = [q for q in runs if q["cold"] == r["cold"]]
        return w["s"] < r["a"] / fps and over(w, r) >= 0.1 and not any(inside(w, q) for q in same) \
            and over(w, r) >= max(over(w, q) for q in same)
    for r in runs:
        r_end = (r["o"] + r["b"] - r["a"]) / fps
        for w in words:
            if (inside(w, r) or mostly(w, r)) and re.sub(r"[^\wäöüß]", "", w["w"].lower()) not in FILLERS and not w.get("drop"):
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
    json.dump({"source": {"w": W, "h": H, "fps": fps}, "zoom_profile": globals().get("ZOOM_PROFILE", "strong"),
               "dropped": [{"w": w["w"], "s": round(w["s"], 2), "why": next((d.get("why") for d in drops if abs(w["s"] + start - d["s"]) < 0.03), "")} for w in words if w.get("drop")],
               "start": start, "end": end, "f0": f0, "f1": f1,
               "duration": round(n_out / fps, 3), "source_duration": round(n / fps, 3), "out": {"w": OUT_W, "h": OUT_H},
               "logo": logo, "emphasis": emphasis, "cold_open": cold, "zooms": zooms, "shots": app_shots, "timeline": pieces,
               "src_shots": shots, "band": band}, open(dest, "w"), indent=1)


# ---------------------------------------------------------------- rendering

def caption_boxes(path):
    """The captions burned into one sample (Apple Vision, tools/text.py): centred text in the lower two thirds."""
    sys.path.insert(0, str(Path(__file__).parent))
    from text import detect
    return [b for b in detect(path) if b["y"] > 0.35 and abs(b["x"] + b["w"] / 2 - 0.5) < 0.2 and b["h"] > 0.012]


def caption_band(boxes):
    """Where the burned-in captions run (fractions of the source): most of them, an odd one left out."""
    if len(boxes) < 3:
        return None
    pct = lambda xs, q: sorted(xs)[min(len(xs) - 1, int(q * len(xs)))]
    return {"x0": round(max(0.0, pct([b["x"] for b in boxes], 0.05) - 0.02), 3), "x1": round(min(1.0, pct([b["x"] + b["w"] for b in boxes], 0.95) + 0.02), 3),
            "y0": round(max(0.0, pct([b["y"] for b in boxes], 0.05) - 0.015), 3), "y1": round(min(1.0, pct([b["y"] + b["h"] for b in boxes], 0.95) + 0.015), 3)}


def hold_band(box, band, W, H):
    """A crop that keeps burned-in captions whole (Ben's Burkhardt shorts, 2026-10-27: the team's 9:16 clips with white
    captions): no zoom so far in that a caption line gets cut off at the edge, and the crop moved over them."""
    if not band:
        return box
    x, y, x2, y2 = box
    cw, ch = x2 - x, y2 - y
    bx0, by0, bx1, by1 = band["x0"] * W, band["y0"] * H, band["x1"] * W, band["y1"] * H
    k = max(1.0, (bx1 - bx0) / cw, (by1 - by0) / ch)
    k = min(k, W / cw, H / ch)  # never past the picture
    cx, cy = x + cw / 2, y + ch / 2
    cw, ch = cw * k, ch * k
    x = min(max(cx - cw / 2, bx1 - cw), bx0)
    y = min(max(cy - ch / 2, by1 - ch), by0)
    x, y = min(max(x, 0.0), W - cw), min(max(y, 0.0), H - ch)
    return (x, y, x + cw, y + ch)


def box_close(cx, cy, W, H, scale, tile=None):
    ch = H / scale
    cw = ch * OUT_W / OUT_H
    x0, x1 = (tile[0] * W, tile[1] * W) if tile else (0, W)  # side-by-side webcams: never into the other one
    if cw > x1 - x0:
        cw = x1 - x0; ch = cw * OUT_H / OUT_W
    x = min(max(cx * W - cw / 2, x0), x1 - cw)
    y = min(max(cy * H - ch * FACE_Y, 0), H - ch)
    return (x, y, x + cw, y + ch)


def box_half(f, W, H, tile=None):
    ch = min(max(f["h"] * H * 3.6, 400), H)
    cw = ch * OUT_W / (OUT_H / 2)
    x0, x1 = (tile[0] * W, tile[1] * W) if tile else (0, W)  # side-by-side webcams: never into the other one
    if cw > x1 - x0:
        cw, ch = x1 - x0, (x1 - x0) * (OUT_H / 2) / OUT_W
    x = min(max(f["x"] * W - cw / 2, x0), x1 - cw)
    y = min(max(f["y"] * H - ch * 0.47, 0), H - ch)  # room above the head
    return (x, y, x + cw, y + ch)


def half_picture(img, f, W, H, tile=None, scale=1.0, band=None):
    """The speaker for the free half (OUT_W x OUT_H/2) while a half-screen graphic runs. Normally a crop (box_half). If the
    face, forehead to chin, doesn't fit in that crop (a very close camera, a narrow webcam tile), the speaker is shown
    smaller (Ben, 2026-10-22: a graphic must never cover part of the face): a bigger box around the face, and wherever it
    reaches past the picture (or the tile) a blurred, darkened copy of the picture fills in."""
    hw, hh = OUT_W, OUT_H // 2
    box = box_half(f, W, H, tile)
    fh = f["h"] * H  # face height in source pixels (Vision: about eyebrows to chin)
    need = (f["x"] * W - 0.5 * fh, f["y"] * H - 0.7 * fh, f["x"] * W + 0.5 * fh, f["y"] * H + 0.6 * fh)  # forehead, chin, cheeks
    if band:
        # burned-in captions: the free half shows the face and the captions under it (else they'd vanish for every
        # half-screen graphic): the widest crop the picture allows, placed over both
        need = (min(need[0], band["x0"] * W), min(need[1], band["y0"] * H), max(need[2], band["x1"] * W), max(need[3], band["y1"] * H))
        cw = min(W, H * OUT_W / (OUT_H / 2)); ch = cw * (OUT_H / 2) / OUT_W
        x = min(max((need[0] + need[2]) / 2 - cw / 2, 0.0), W - cw)
        y = min(max(min(need[1] - 0.02 * H, need[3] - ch), 0.0), H - ch) if need[3] - need[1] <= ch else need[1]
        box = (x, y, x + cw, y + ch)
    if box[0] <= need[0] and box[1] <= need[1] and box[2] >= need[2] and box[3] >= need[3]:
        if scale > 1.0:
            # the zooms run here too (Ben, 2026-10-22), around the face, but never so far that forehead to chin leaves the
            # picture: the zoom is held back where it would
            cx, cy = f["x"] * W, f["y"] * H
            room = [(cx - box[0]) / max(cx - need[0], 1), (cy - box[1]) / max(cy - need[1], 1),
                    (box[2] - cx) / max(need[2] - cx, 1), (box[3] - cy) / max(need[3] - cy, 1)]
            k = max(1.0, min(scale, *room))
            box = (cx - (cx - box[0]) / k, cy - (cy - box[1]) / k, cx + (box[2] - cx) / k, cy + (box[3] - cy) / k)
        return img.resize((hw, hh), Image.Resampling.LANCZOS, box=box)
    # zoomed out: a box with the face and some room (the half's shape), centred on the face like box_half
    nw, nh = need[2] - need[0], need[3] - need[1]
    dh = max(nh * 1.15, nw * 1.15 * hh / hw)  # just enough room: as little zoom-out as possible
    dw = dh * hw / hh
    dx0, dy0 = f["x"] * W - dw / 2, (need[1] + need[3]) / 2 - dh * 0.5
    ax0, ax1 = (tile[0] * W, tile[1] * W) if tile else (0, W)
    s = hw / dw  # source px -> half px
    out = img.resize((hw, hh), Image.Resampling.LANCZOS, box=box).filter(ImageFilter.GaussianBlur(28))
    out = ImageEnhance.Brightness(out).enhance(0.55)
    rx0, ry0, rx1, ry1 = max(dx0, ax0), max(dy0, 0), min(dx0 + dw, ax1), min(dy0 + dh, H)
    if rx1 - rx0 > 2 and ry1 - ry0 > 2:
        sharp = img.resize((max(1, round((rx1 - rx0) * s)), max(1, round((ry1 - ry0) * s))), Image.Resampling.LANCZOS, box=(rx0, ry0, rx1, ry1))
        out.paste(sharp, (round((rx0 - dx0) * s), round((ry0 - dy0) * s)))
    return out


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


# The episode's burned-in logo goes, letter by letter (Ben, 2026-11-05: delogo blanked the whole box and smeared it;
# in the remote episodes, Victoria Kurz, the box sits right at the guest's head and her headphones smeared with it).
# The letters are the pixels that are white (or the logo's green) in most of a few frames across the clip; in each
# frame only those that are still logo-coloured are filled (something in front of them, a head, stays as it is), from
# the picture around them (normalized blur, growing radius). numpy + PIL only.
def _logo_coloured(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return (a.min(-1) > 190) | ((g > 160) & (r < 150) & (g - b > 35))


def logo_glyphs(raw, f0, f1, box):
    import numpy as np
    x, y, w, h = box
    n, shots = 9, []
    for i in range(n):
        f = f0 + round((f1 - f0 - 1) * (i + 0.5) / n)
        out = subprocess.run(["ffmpeg", "-v", "error", "-i", raw, "-an", "-vf", f"{trim(f, f + 1)},format=rgb24,crop={w}:{h}:{x}:{y}",
                              "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
        if len(out) == w * h * 3:
            shots.append(np.frombuffer(out, np.uint8).reshape(h, w, 3).astype(np.int16))
    if not shots:
        return None
    share = np.mean([_logo_coloured(a) for a in shots], 0)
    return share >= 0.55


def unlogo(img, box, glyphs):
    import numpy as np
    if glyphs is None or not glyphs.any():
        return img
    x, y, w, h = box
    roi = img.crop((x, y, x + w, y + h))
    a = np.asarray(roi).astype(np.float32)
    now = glyphs & _logo_coloured(a.astype(np.int16))
    if not now.any():
        return img
    # the letters' soft edges too, but only next to a letter that is visible now
    hole = np.asarray(Image.fromarray((now * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0
    known = (~hole).astype(np.float32)
    cur = a * known[..., None]
    for rad in (2, 4, 8, 16, 32):
        num = np.asarray(Image.fromarray(np.clip(cur, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(rad))).astype(np.float32)
        den = np.asarray(Image.fromarray((known * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(rad))).astype(np.float32) / 255
        new = (known == 0) & (den > 0.2)
        if new.any():
            cur[new] = (num / np.maximum(den[..., None], 1e-3))[new]
            known[new] = 1
    a[hole] = cur[hole]
    out = img.copy()
    out.paste(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), (x, y))
    return out


class Frames:
    """Source frames in any order: reads forward on one decoder and starts a new one when the timeline jumps back."""
    def __init__(self, raw, f0, f1, W, H, logo=None):
        self.raw, self.f0, self.f1, self.size, self.dec, self.pos = raw, f0, f1, W * H * 3, None, None
        self.box = None if logo == [] else (logo or [round(v * W / 1920) for v in LOGO])
        self.W, self.H = W, H
        self.glyphs = logo_glyphs(raw, f0, f1, self.box) if self.box else None

    def get(self, f):
        if self.dec is None or f < self.pos:
            self.close()
            self.dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", self.raw, "-an", "-vf", trim(self.f0 + f, self.f1),
                                         "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            self.pos, self.buf = f, None
        while self.pos <= f:
            got = self.dec.stdout.read(self.size)
            if len(got) == self.size:
                self.buf = got
            elif self.buf is None:  # nothing decoded at all: black rather than a crash
                self.buf = bytes(self.size)
            self.pos += 1  # past the end of the picture: the last frame holds
        img = Image.frombuffer("RGB", (self.W, self.H), self.buf, "raw", "RGB", 0, 1)
        return unlogo(img, self.box, self.glyphs) if self.box else img

    def close(self):
        if self.dec:
            self.dec.stdout.close()
            self.dec.kill()
            self.dec.wait()
            self.dec = None


def render(raw, edit_path, dest, base=None, audio=None):
    """audio: the sound to use instead of raw.mp4's, on raw.mp4's timeline (tools/enhance.py, the voice enhancer)."""
    p = json.load(open(edit_path))
    use_zoom(p.get("zoom_profile", "normal"))  # the creep of the profile the plan was made with (older plans: normal)
    W, H, fps = p["source"]["w"], p["source"]["h"], p["source"]["fps"]
    pieces, shots, halves, band = p["timeline"], p["src_shots"], p.get("halves", []), p.get("band")
    afilter = audio_filter(pieces, p["f0"], fps)
    snd = audio or raw
    outs = [(encoder(dest, fps, snd, afilter), True)] + ([(encoder(base, fps, snd, afilter), False)] if base else [])
    src = Frames(raw, p["f0"], p["f1"], W, H, p.get("logo"))
    for pc in pieces:
        s = shots[pc["shot"]]
        for f in range(pc["a"], pc["b"]):
            k = pc["o"] + f - pc["a"]
            t = k / fps
            img = src.get(f)
            half = next((h for h in halves if h["s"] <= t < h["e"]), None)
            # burned-in captions: no stacked split of a two-shot (it cuts the captions); the picture stays whole
            kind = "close" if band and s["kind"] == "wide" else s["kind"]
            frames = {}
            for proc, zoomed in outs:
                scale = scale_at(pc, fps, k, p["zooms"]) if zoomed and kind == "close" else 1.0
                if scale not in frames:
                    if half and kind != "wide":
                        # the speaker moves into the free half; the graphic covers the other one
                        cx, cy = s["path"][min(f - s["s"], len(s["path"]) - 1)] if s["kind"] == "close" else (0.5, 0.4)
                        out = Image.new("RGB", (OUT_W, OUT_H))
                        out.paste(half_picture(img, {"x": cx, "y": cy, "h": s.get("face_h", 0.25)}, W, H, s.get("tile"), scale, band),
                                  (0, OUT_H // 2 if half["place"] == "top" else 0))
                    elif kind == "wide":
                        a, b = s["faces"][:2]
                        out = Image.new("RGB", (OUT_W, OUT_H))
                        out.paste(img.resize((OUT_W, OUT_H // 2), Image.Resampling.LANCZOS, box=box_half(a, W, H)), (0, 0))
                        out.paste(img.resize((OUT_W, OUT_H // 2), Image.Resampling.LANCZOS, box=box_half(b, W, H)), (0, OUT_H // 2))
                    else:
                        cx, cy = s["path"][min(f - s["s"], len(s["path"]) - 1)] if s["kind"] == "close" else (0.5, 0.4)
                        out = img.resize((OUT_W, OUT_H), Image.Resampling.LANCZOS, box=hold_band(box_close(cx, cy, W, H, scale, s.get("tile")), band, W, H))
                    frames[scale] = out.tobytes()
                proc.stdin.write(frames[scale])
    src.close()
    for proc, _ in outs:
        proc.stdin.close()
        if proc.wait() != 0:
            raise RuntimeError(f"ffmpeg encode failed for {dest}")


if __name__ == "__main__":
    if sys.argv[1] == "locate":
        print(json.dumps(locate(sys.argv[2], sys.argv[3], float(sys.argv[4]), "--exact" in sys.argv)))
    elif sys.argv[1] == "plan":
        a = sys.argv
        opt = lambda k: a[a.index(k) + 1] if k in a else None
        ZOOM_PROFILE = use_zoom(opt("--zoom"))
        plan(a[2], a[3], float(a[4]), float(a[5]), a[6], opt("--emphasis"), opt("--transcript-out"), opt("--drop"), opt("--keep"), "--burned" in a, "--no-logo" in a)
    elif sys.argv[1] == "render":
        render(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[sys.argv.index("--base") + 1] if "--base" in sys.argv else None,
               sys.argv[sys.argv.index("--audio") + 1] if "--audio" in sys.argv else None)
