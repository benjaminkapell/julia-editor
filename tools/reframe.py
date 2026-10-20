"""reframe.py — a 16:9 BTA episode section -> a 9:16 TikTok clip.

    reframe.py locate <transcript.json> <hook line> <length>      -> {"start", "end"} in the file's time
    reframe.py plan   <raw.mp4> <transcript.json> <start> <end> <plan.json>
    reframe.py render <raw.mp4> <plan.json> <out.mp4> [--no-zoom]

The YouTube episodes cut between three cameras: guest close-up, Mark close-up and a wide shot of the
table. Each shot gets its own framing:
  close  one face fills the frame; a 9:16 window follows it (static per shot, like a camera operator)
  wide   two faces: stacked split, guest on top and Mark below (the BTA TikTok format)
Who is the guest: the two people are told apart by the colour under their face (shirts differ across
cameras, faces at different angles don't); the guest is the one with the most close-up time in the clip.
Zooms: hard punch-ins (1.0 <-> 1.14) at sentence starts on close-ups, never closer than 2.5 s apart.
The plan's times are clip times (0 = <start>); the same plan drives the CapCut export.
The burned-in "Behind The Athletes" logo (top right of the episode) is blanked out before cropping.
"""
import json
import re
import subprocess
from difflib import SequenceMatcher
import sys
import tempfile
from pathlib import Path

import Quartz
import Vision
from Foundation import NSURL

OUT_W, OUT_H = 1080, 1920
ZOOM = 1.14
ZOOM_GAP = 2.5          # s between zoom changes
MIN_SHOT = 0.5          # shorter shots merge into the previous one
LOGO = (1590, 100, 200, 125)  # x, y, w, h in a 1920x1080 frame


def sh(*args) -> str:
    return subprocess.run(args, check=True, capture_output=True, text=True).stdout


def probe(path):
    j = json.loads(sh("ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", path))
    v = next(s for s in j["streams"] if s["codec_type"] == "video")
    n, d = map(int, (v.get("avg_frame_rate") or "25/1").split("/"))
    return {"w": v["width"], "h": v["height"], "fps": n / d if d else 25, "duration": float(j["format"]["duration"])}


def cuts(path, start, end):
    """Hard cuts between start and end, as clip times."""
    out = subprocess.run(["ffmpeg", "-v", "info", "-ss", str(start), "-to", str(end), "-i", path,
                          "-vf", "scale=320:-2,select='gt(scene,0.35)',showinfo", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    return [float(t) for t in re.findall(r"pts_time:([0-9.]+)", out)]


def grab(path, t, dest):
    sh("ffmpeg", "-v", "error", "-y", "-ss", f"{t:.3f}", "-i", path, "-frames:v", "1", "-q:v", "3", dest)
    src = Quartz.CGImageSourceCreateWithURL(NSURL.fileURLWithPath_(dest), None)
    return Quartz.CGImageSourceCreateImageAtIndex(src, 0, None)


def faces(img):
    req = Vision.VNDetectFaceRectanglesRequest.alloc().init()
    Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(img, {}).performRequests_error_([req], None)
    out = []
    for r in req.results() or []:
        b = r.boundingBox()
        out.append({"x": b.origin.x + b.size.width / 2, "y": 1 - b.origin.y - b.size.height / 2, "h": b.size.height, "w": b.size.width})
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


def sentence_starts(words):
    starts, prev_end = [], True
    for w in words:
        if prev_end:
            starts.append(w["s"])
        prev_end = bool(re.search(r"[.!?…]$", w["w"]))
    return starts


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


def plan(raw, transcript, start, end, dest):
    info = probe(raw)
    dur = end - start
    bounds = [0.0] + [t for t in cuts(raw, start, end) if MIN_SHOT < t < dur - MIN_SHOT] + [dur]
    shots = []
    with tempfile.TemporaryDirectory() as tmp:
        for i, (s, e) in enumerate(zip(bounds, bounds[1:])):
            if shots and e - s < MIN_SHOT:
                shots[-1]["e"] = e
                continue
            seen = []
            for k, frac in enumerate((0.25, 0.5, 0.75)):
                img = grab(raw, start + s + (e - s) * frac, f"{tmp}/f{i}_{k}.jpg")
                fs = [f for f in faces(img) if f["h"] > 0.05 and not (0.8 < f["x"] < 0.95 and f["y"] < 0.2)]
                for f in fs:
                    f["colour"] = torso_colour(img, f)
                seen.append(fs)
            mid = max(seen, key=len)
            big = [f for f in mid if f["h"] > 0.17]
            if len(big) == 1 or (mid and len(mid) == 1):
                f = (big or mid)[0]
                xs = sorted(ff["x"] for fs in seen for ff in fs if abs(ff["x"] - f["x"]) < 0.15) or [f["x"]]
                shots.append({"s": s, "e": e, "kind": "close", "faces": [{**f, "x": xs[len(xs) // 2]}]})
            elif len(mid) >= 2:
                two = sorted(sorted(mid, key=lambda f: -f["h"])[:2], key=lambda f: f["x"])
                shots.append({"s": s, "e": e, "kind": "wide", "faces": two})
            else:
                shots.append({"s": s, "e": e, "kind": "none", "faces": []})

    # who is who: two shirt colours; the guest has the most close-up time
    closes = [s for s in shots if s["kind"] == "close" and s["faces"][0].get("colour")]
    guest_colour = None
    if closes:
        a = closes[0]["faces"][0]["colour"]
        b = max((s["faces"][0]["colour"] for s in closes), key=lambda c: dist(c, a))
        time = {0: 0.0, 1: 0.0}
        for s in closes:
            c = s["faces"][0]["colour"]
            time[0 if dist(c, a) <= dist(c, b) else 1] += s["e"] - s["s"]
        guest_colour, host_colour = (a, b) if time[0] >= time[1] else (b, a)
    for s in shots:
        if s["kind"] == "wide" and guest_colour and all(f.get("colour") for f in s["faces"]):
            s["faces"].sort(key=lambda f: dist(f["colour"], guest_colour))  # guest first = top
        if s["kind"] == "close" and guest_colour and s["faces"][0].get("colour"):
            c = s["faces"][0]["colour"]
            s["who"] = "guest" if dist(c, guest_colour) <= dist(c, host_colour) else "host"
        elif s["kind"] == "wide":
            s["who"] = "both"
        for f in s["faces"]:
            f.pop("colour", None)

    # zooms: alternate at sentence starts on close-ups
    words = [w for w in json.load(open(transcript)).get("words", []) if start <= w["s"] < end]
    starts = [t - start for t in sentence_starts(words)]
    zooms = []
    for s in shots:
        level, last = 1.0, s["s"]
        pieces = []
        if s["kind"] == "close":
            for t in starts:
                if s["s"] + 1.5 < t < s["e"] - 1.0 and t - last >= ZOOM_GAP:
                    pieces.append({"s": last, "e": t, "scale": level})
                    level = ZOOM if level == 1.0 else 1.0
                    last = t
        pieces.append({"s": last, "e": s["e"], "scale": level})
        s["zooms"] = pieces
        zooms += [{"t": round(p["s"], 3), "scale": p["scale"]} for p in pieces]

    json.dump({"source": {"w": info["w"], "h": info["h"], "fps": info["fps"]}, "start": start, "end": end,
               "duration": round(dur, 3), "out": {"w": OUT_W, "h": OUT_H}, "shots": shots, "zooms": zooms},
              open(dest, "w"), indent=1)


def crop_close(f, W, H, scale):
    ch = H / scale
    cw = ch * OUT_W / OUT_H
    x = min(max(f["x"] * W - cw / 2, 0), W - cw)
    y = min(max(f["y"] * H - ch * 0.38, 0), H - ch)  # face a bit above the middle
    return cw, ch, x, y


def crop_half(f, W, H):
    ch = min(max(f["h"] * H * 3.6, 400), H)
    cw = ch * OUT_W / (OUT_H / 2)
    if cw > W:
        cw, ch = W, W * (OUT_H / 2) / OUT_W
    x = min(max(f["x"] * W - cw / 2, 0), W - cw)
    y = min(max(f["y"] * H - ch * 0.47, 0), H - ch)  # room above the head
    return cw, ch, x, y


def render(raw, plan_path, dest, zoom=True):
    p = json.load(open(plan_path))
    W, H = p["source"]["w"], p["source"]["h"]
    lx, ly, lw, lh = [round(v * W / 1920) for v in LOGO]
    pieces = []
    for s in p["shots"]:
        for z in (s["zooms"] if zoom else [{"s": s["s"], "e": s["e"], "scale": 1.0}]):
            pieces.append((s, z))
    parts, labels = [f"[0:v]trim=start={p['start']}:end={p['end']},setpts=PTS-STARTPTS,delogo=x={lx}:y={ly}:w={lw}:h={lh},split={len(pieces)}" + "".join(f"[i{k}]" for k in range(len(pieces)))], []
    for k, (s, z) in enumerate(pieces):
        seg = f"[i{k}]trim=start={z['s']:.3f}:end={z['e']:.3f},setpts=PTS-STARTPTS"
        if s["kind"] == "wide":
            (a, b) = s["faces"][:2]
            c1, c2 = crop_half(a, W, H), crop_half(b, W, H)
            parts.append(f"{seg},split=2[w{k}a][w{k}b]")
            parts.append(f"[w{k}a]crop={c1[0]:.0f}:{c1[1]:.0f}:{c1[2]:.0f}:{c1[3]:.0f},scale={OUT_W}:{OUT_H // 2}:flags=lanczos,setsar=1[t{k}]")
            parts.append(f"[w{k}b]crop={c2[0]:.0f}:{c2[1]:.0f}:{c2[2]:.0f}:{c2[3]:.0f},scale={OUT_W}:{OUT_H // 2}:flags=lanczos,setsar=1[u{k}]")
            parts.append(f"[t{k}][u{k}]vstack[p{k}]")
        else:
            f = s["faces"][0] if s["faces"] else {"x": 0.5, "y": 0.4}
            cw, ch, x, y = crop_close(f, W, H, z["scale"])
            parts.append(f"{seg},crop={cw:.0f}:{ch:.0f}:{x:.0f}:{y:.0f},scale={OUT_W}:{OUT_H}:flags=lanczos,setsar=1[p{k}]")
        labels.append(f"[p{k}]")
    parts.append("".join(labels) + f"concat=n={len(labels)}:v=1:a=0,format=yuv420p[v]")
    parts.append(f"[0:a]atrim=start={p['start']}:end={p['end']},asetpts=PTS-STARTPTS[a]")
    sh("ffmpeg", "-v", "error", "-y", "-i", raw, "-filter_complex", ";".join(parts), "-map", "[v]", "-map", "[a]",
       "-r", str(round(p["source"]["fps"])), "-c:v", "h264_videotoolbox", "-b:v", "14M", "-c:a", "aac", "-b:a", "192k",
       "-movflags", "+faststart", dest)


if __name__ == "__main__":
    if sys.argv[1] == "locate":
        print(json.dumps(locate(sys.argv[2], sys.argv[3], float(sys.argv[4]))))
    elif sys.argv[1] == "plan":
        plan(sys.argv[2], sys.argv[3], float(sys.argv[4]), float(sys.argv[5]), sys.argv[6])
    elif sys.argv[1] == "render":
        render(sys.argv[2], sys.argv[3], sys.argv[4], zoom="--no-zoom" not in sys.argv)
