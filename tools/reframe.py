"""reframe.py — a 16:9 BTA episode section -> a 9:16 TikTok clip, shot like a camera operator would.

    reframe.py locate <transcript.json> <hook line> <length>        -> {"start", "end"} in the file's time
    reframe.py plan   <raw.mp4> <transcript.json> <start> <end> <edit.json> [emphasis.json]
    reframe.py render <raw.mp4> <edit.json> <out.mp4> [--base <base.mp4>]

The YouTube episodes cut between three cameras: guest close-up, Mark close-up and a wide shot of the
table. Everything is counted in frames of the same decode (trim by frame number), so a new framing starts
on exactly the first frame of the new shot: cut detection and rendering can't drift apart.
  close  a virtual camera on the face: it holds still while the face moves a little (dead zone) and eases
         along a smoothed path when it moves more, so it never jitters
  wide   stacked split, guest on top and Mark below (the BTA TikTok format); each half is a still frame
Who is the guest: the two people are told apart by the colour of their shirt (both shoulders; the mic sits
in the middle); the guest is the one with the most close-up time in the clip.
Zooms: slow pushes (ease in-out) that land on the words that carry the clip (emphasis.json from
tools/emphasis.py: the punchline, a number, a name), hold, then ease back out. Close-ups only; a cut
ends a zoom. The face stays tracked during the zoom.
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
PUSH_IN, HOLD, EASE_OUT = 1.2, 1.4, 1.1   # s
PEAK = {1: 1.12, 2: 1.2}  # zoom by strength
LOGO = (1590, 100, 200, 125)  # x, y, w, h in a 1920x1080 frame


def sh(*args) -> str:
    return subprocess.run(args, check=True, capture_output=True, text=True).stdout


def probe(path):
    j = json.loads(sh("ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", path))
    v = next(s for s in j["streams"] if s["codec_type"] == "video")
    n, d = map(int, (v.get("avg_frame_rate") or "25/1").split("/"))
    return {"w": v["width"], "h": v["height"], "fps": n / d if d else 25, "duration": float(j["format"]["duration"])}


def trim(f0, f1):
    return f"trim=start_frame={f0}:end_frame={f1},setpts=PTS-STARTPTS"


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
    (clip length kept within 30-90 s). The section download's own start is only roughly right."""
    words = json.load(open(transcript)).get("words", [])
    target = norm(hook)[:80]
    best, best_i = 0.0, 0
    for i in range(len(words)):
        window = norm(" ".join(w["w"] for w in words[i:i + 25]))[:len(target)]
        r = SequenceMatcher(None, target, window).ratio()
        if r > best:
            best, best_i = r, i
    # start at the beginning of that sentence: Claude words the hook from YouTube's captions, the
    # speaker often begins a few words earlier ("Ich saß …, bin ich in die Sauna gegangen")
    j = best_i
    while j > 0 and not re.search(r"[.!?…]$", words[j - 1]["w"]) and words[best_i]["s"] - words[j - 1]["s"] <= 6:
        j -= 1
    if j > 0 and not re.search(r"[.!?…]$", words[j - 1]["w"]):
        j = best_i  # no sentence start within 6 s: keep the matched word
    best_i = j
    start = words[best_i]["s"] if words else 0.0
    ends = [w["e"] for w in words[best_i:] if re.search(r"[.!?…]$", w["w"]) and 30 <= w["e"] - start <= 90]
    end = min(ends, key=lambda e: abs(e - start - length)) if ends else start + min(max(length, 30), 90)
    return {"start": round(max(0.0, start - 0.15), 3), "end": round(end + 0.35, 3), "match": round(best, 2)}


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


def zoom_events(emphasis, shots, fps):
    """A push for each emphasis that falls in a close-up with room: in over PUSH_IN s, landing at the
    end of the word, HOLD s, out over EASE_OUT s; a cut ends it."""
    events = []
    for e in sorted(emphasis, key=lambda e: e["s"]):
        land = e["e"]
        shot = next((s for s in shots if s["kind"] == "close" and s["s"] / fps + 0.3 < land <= s["e"] / fps), None)
        if not shot:
            continue
        t0 = max(shot["s"] / fps + 0.1, land - PUSH_IN)
        if land - t0 < 0.45 or (events and t0 < events[-1]["t3"]):
            continue
        t2 = land + HOLD
        t3 = min(t2 + EASE_OUT, shot["e"] / fps)
        events.append({"t0": round(t0, 3), "t1": round(land, 3), "t2": round(min(t2, t3), 3), "t3": round(t3, 3),
                       "scale": PEAK.get(e.get("strength", 1), PEAK[1]), "word": e.get("word", "")})
    return events


def zoom_at(events, t):
    z = 1.0
    for e in events:
        if e["t0"] <= t < e["t3"]:
            if t < e["t1"]:
                k = ease((t - e["t0"]) / (e["t1"] - e["t0"]))
            elif t < e["t2"]:
                k = 1.0
            else:
                k = 1.0 - ease((t - e["t2"]) / max(0.01, e["t3"] - e["t2"]))
            z = max(z, 1 + (e["scale"] - 1) * k)
    return z


def fallback_emphasis(words, start, end):
    """Without Claude's picks: numbers and names (capitalised mid-sentence), at least 5 s apart, max 4."""
    out, prev_end, last = [], True, -99.0
    for w in words:
        if not (start <= w["s"] < end):
            prev_end = bool(re.search(r"[.!?…]$", w["w"]))
            continue
        bare = re.sub(r"[^\w]", "", w["w"])
        strong = bool(re.search(r"\d", bare)) or (bare[:1].isupper() and not prev_end and len(bare) > 3)
        if strong and w["s"] - start - last >= 5:
            out.append({"s": w["s"] - start, "e": w["e"] - start, "word": w["w"], "strength": 1})
            last = w["s"] - start
        prev_end = bool(re.search(r"[.!?…]$", w["w"]))
    return out[:4]


def plan(raw, transcript, start, end, dest, emphasis_path=None):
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
        samples = {}
        for i, p in enumerate(sorted(Path(tmp).glob("s_*.jpg"))):
            img = load(p)
            fs = faces(img)
            for f in fs:
                f["colour"] = torso_colour(img, f)
            samples[i * every] = fs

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
        for s in shots:
            if s["kind"] == "close" and s.get("colour"):
                s["who"] = "guest" if dist(s["colour"], guest) <= dist(s["colour"], host) else "host"
            elif s["kind"] == "wide":
                if all(f.get("colour") for f in s["faces"]):
                    s["faces"].sort(key=lambda f: dist(f["colour"], guest))  # guest first = top
                s["who"] = "both"
    for s in shots:
        s.pop("colour", None)
        for f in s.get("faces", []):
            f.pop("colour", None)

    words = json.load(open(transcript)).get("words", [])
    emphasis = json.load(open(emphasis_path)) if emphasis_path and Path(emphasis_path).exists() else fallback_emphasis(words, start, end)
    zooms = zoom_events(emphasis, shots, fps)
    # the rest of the app works in seconds; fs/fe keep the exact frames for rendering
    for shot in shots:
        shot["fs"], shot["fe"] = shot["s"], shot["e"]
        shot["s"], shot["e"] = round(shot["fs"] / fps, 3), round(shot["fe"] / fps, 3)
    json.dump({"source": {"w": W, "h": H, "fps": fps}, "start": start, "end": end, "f0": f0, "f1": f1,
               "duration": round(n / fps, 3), "out": {"w": OUT_W, "h": OUT_H}, "emphasis": emphasis,
               "zooms": zooms, "shots": shots}, open(dest, "w"), indent=1)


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


def encoder(dest, fps, raw, a0, a1):
    return subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{OUT_W}x{OUT_H}", "-r", str(fps),
                             "-i", "-", "-i", raw, "-map", "0:v", "-map", "1:a", "-af", f"atrim=start={a0:.4f}:end={a1:.4f},asetpts=PTS-STARTPTS",
                             "-c:v", "h264_videotoolbox", "-b:v", "14M", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k",
                             "-movflags", "+faststart", dest], stdin=subprocess.PIPE)


def render(raw, edit_path, dest, base=None):
    p = json.load(open(edit_path))
    W, H, fps = p["source"]["w"], p["source"]["h"], p["source"]["fps"]
    f0, f1 = p["f0"], p["f1"]
    lx, ly, lw, lh = [round(v * W / 1920) for v in LOGO]
    dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", raw, "-an", "-vf", f"{trim(f0, f1)},delogo=x={lx}:y={ly}:w={lw}:h={lh}",
                            "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    outs = [(encoder(dest, fps, raw, f0 / fps, f1 / fps), True)] + ([(encoder(base, fps, raw, f0 / fps, f1 / fps), False)] if base else [])
    size = W * H * 3
    halves = p.get("halves", [])
    shot_at = [None] * (f1 - f0)
    for s in p["shots"]:
        for f in range(s["fs"], min(s["fe"], len(shot_at))):
            shot_at[f] = s
    for k in range(f1 - f0):
        buf = dec.stdout.read(size)
        if len(buf) < size:
            break
        img = Image.frombuffer("RGB", (W, H), buf, "raw", "RGB", 0, 1)
        s = shot_at[k] or {"kind": "none"}
        t = k / fps
        half = next((h for h in halves if h["s"] <= t < h["e"]), None)
        z = zoom_at(p["zooms"], t) if s["kind"] == "close" and not half else 1.0
        frames = {}
        for proc, zoomed in outs:
            scale = z if zoomed else 1.0
            if scale not in frames:
                if half and s["kind"] != "wide":
                    # the speaker moves into the free half; the graphic covers the other one
                    cx, cy = s["path"][min(k - s["fs"], len(s["path"]) - 1)] if s["kind"] == "close" else (0.5, 0.4)
                    f = {"x": cx, "y": cy, "h": s.get("face_h", 0.25)}
                    out = Image.new("RGB", (OUT_W, OUT_H))
                    out.paste(img.resize((OUT_W, OUT_H // 2), Image.Resampling.LANCZOS, box=box_half(f, W, H)),
                              (0, OUT_H // 2 if half["place"] == "top" else 0))
                elif s["kind"] == "wide":
                    a, b = s["faces"][:2]
                    out = Image.new("RGB", (OUT_W, OUT_H))
                    out.paste(img.resize((OUT_W, OUT_H // 2), Image.Resampling.LANCZOS, box=box_half(a, W, H)), (0, 0))
                    out.paste(img.resize((OUT_W, OUT_H // 2), Image.Resampling.LANCZOS, box=box_half(b, W, H)), (0, OUT_H // 2))
                else:
                    cx, cy = s["path"][min(k - s["fs"], len(s["path"]) - 1)] if s["kind"] == "close" else (0.5, 0.4)
                    out = img.resize((OUT_W, OUT_H), Image.Resampling.LANCZOS, box=box_close(cx, cy, W, H, scale))
                frames[scale] = out.tobytes()
            proc.stdin.write(frames[scale])
    dec.stdout.close()
    dec.wait()
    for proc, _ in outs:
        proc.stdin.close()
        if proc.wait() != 0:
            raise RuntimeError(f"ffmpeg encode failed for {dest}")


if __name__ == "__main__":
    if sys.argv[1] == "locate":
        print(json.dumps(locate(sys.argv[2], sys.argv[3], float(sys.argv[4]))))
    elif sys.argv[1] == "plan":
        plan(sys.argv[2], sys.argv[3], float(sys.argv[4]), float(sys.argv[5]), sys.argv[6], sys.argv[7] if len(sys.argv) > 7 else None)
    elif sys.argv[1] == "render":
        render(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[sys.argv.index("--base") + 1] if "--base" in sys.argv else None)
