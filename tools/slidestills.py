"""slidestills.py <video> <out-dir> < windows.json -> JSON {windows: {id: [still...]}}, the best stills for slides.

windows.json: [{"id", "s", "e", "who": "guest"|"host"|"any", "n", "frame": "close"|"wide"}] in seconds of <video>.
Per window: frames at 4/s, Apple Vision finds the faces and rates each one (face capture quality: sharp, eyes open,
facing the camera, well lit). The n best (at least 0.75 s apart) are saved at the video's full size as
<out-dir>/<id>_<k>.jpg. Each still: {file, t, score, face: {x, y, w, h} (0..1, top-left origin), who}.

Guest or host: Apple Vision's image feature print of each face (a 768-number description of the crop) tells people
apart: same person about 0.2-0.7 apart, Mark vs a guest 0.8-0.95 (Beate Wagner episode, 2026-10-31; shirt colours
failed when both wore dark shirts, Trapp). The guest is the typical face of the guest's windows, the host the typical
face of those far from it; every frame goes to the nearer of the two. A host window shows Mark (his question).
"""
import json
import os
import subprocess
import sys
import tempfile

import numpy as np
import Quartz
import Vision
from Foundation import NSURL
from PIL import Image, ImageFilter, ImageStat

FPS = 4


def vision(path):
    """the faces (with Vision's capture quality) and the feature print of the biggest one"""
    src = Quartz.CGImageSourceCreateWithURL(NSURL.fileURLWithPath_(path), None)
    img = Quartz.CGImageSourceCreateImageAtIndex(src, 0, None)
    req = Vision.VNDetectFaceCaptureQualityRequest.alloc().init()
    handler = Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(img, {})
    handler.performRequests_error_([req], None)
    out = []
    for r in req.results() or []:
        b = r.boundingBox()
        q = r.faceCaptureQuality()
        out.append({"x": b.origin.x, "y": 1 - b.origin.y - b.size.height, "w": b.size.width, "h": b.size.height,
                    "q": float(q) if q is not None else 0.0})
    if not out:
        return out, None
    f = max(out, key=lambda x: x["w"] * x["h"])
    W, H = Quartz.CGImageGetWidth(img), Quartz.CGImageGetHeight(img)
    rect = Quartz.CGRectMake(max(0, (f["x"] - 0.2 * f["w"]) * W), max(0, (f["y"] - 0.2 * f["h"]) * H), f["w"] * 1.4 * W, f["h"] * 1.4 * H)
    crop = Quartz.CGImageCreateWithImageInRect(img, rect)
    fp = Vision.VNGenerateImageFeaturePrintRequest.alloc().init()
    Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(crop, {}).performRequests_error_([fp], None)
    o = (fp.results() or [None])[0]
    vec = np.frombuffer(bytes(o.data()), dtype=np.float32 if o.elementType() == 1 else np.float64) if o else None
    return out, vec


def dist(a, b):
    return float(np.linalg.norm(a - b))


def medoid(vs):
    vs = vs[:: max(1, len(vs) // 40)]  # at most ~40
    return min(vs, key=lambda a: sum(dist(a, b) for b in vs))


def sharpness(im, f):
    W, H = im.size
    box = (int(f["x"] * W), int(f["y"] * H), int((f["x"] + f["w"]) * W), int((f["y"] + f["h"]) * H))
    g = im.crop(box).convert("L").resize((128, 128))
    return ImageStat.Stat(g.filter(ImageFilter.FIND_EDGES)).var[0]


def frames(video, s, e, d):
    subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{s:.2f}", "-to", f"{e:.2f}", "-i", video, "-vf",
                    f"fps={FPS},scale=1280:-2", "-q:v", "3", os.path.join(d, "f_%04d.jpg")], check=True)
    return sorted(os.path.join(d, f) for f in os.listdir(d) if f.endswith(".jpg"))


def main(video, out):
    wins = json.load(sys.stdin)
    os.makedirs(out, exist_ok=True)
    seen = {}  # window id -> [{t, face, sig, sharp}]
    for w in wins:
        s, e = max(0.0, w["s"]), w["e"]
        with tempfile.TemporaryDirectory() as d:
            rows = []
            for i, p in enumerate(frames(video, s, e, d)):
                fs, vec = vision(p)
                if not fs:
                    continue
                f = max(fs, key=lambda x: x["w"] * x["h"])  # the person in front
                im = Image.open(p)
                rows.append({"t": round(s + i / FPS, 2), "face": f, "faces": len(fs), "sig": vec, "sharp": sharpness(im, f)})
            seen[w["id"]] = rows
        print(f"PROGRESS {len(seen)}/{len(wins)}", file=sys.stderr, flush=True)

    # the guest's face: the typical one in the guest windows (all windows if there are none); the host's: the typical
    # one of the faces far from it (none: only one person in this moment)
    allv = [r["sig"] for rows in seen.values() for r in rows if r["sig"] is not None]
    # (the spoken spans only: a whole-moment window for a last slide is mostly whoever the cameras show, Mark included)
    gs = ([r["sig"] for w in wins if w.get("who") == "guest" and w.get("frame") != "wide" for r in seen[w["id"]] if r["sig"] is not None]
          or [r["sig"] for w in wins if w.get("who") == "guest" for r in seen[w["id"]] if r["sig"] is not None] or allv)
    guest = medoid(gs) if gs else None
    far = [v for v in allv if guest is not None and dist(v, guest) > 0.75]
    host = medoid(far) if len(far) >= 2 else None

    result = {}
    for w in wins:
        rows = seen[w["id"]]
        for r in rows:
            v = r["sig"]
            r["who"] = "?" if v is None or guest is None else "guest" if host is None or dist(v, guest) <= dist(v, host) else "host"
        want = w.get("who", "any")
        pool = [r for r in rows if want == "any" or r["who"] == want] or rows
        mx = max([r["sharp"] for r in pool] or [1]) or 1
        for r in pool:
            f = r["face"]
            if w.get("frame") == "wide":  # a full-height portrait: a medium shot with room above the head
                size = max(0.0, 1 - abs(f["h"] - 0.17) / 0.17)
            else:  # a close-up is worth more, up to about a third of the picture's height
                size = min(1.0, f["h"] / 0.32)
            r["score"] = round(f["q"] * 0.6 + size * 0.25 + (r["sharp"] / mx) * 0.15 - (0.1 if r["faces"] > 1 else 0), 4)
        pool.sort(key=lambda r: -r["score"])
        keep = []
        for r in pool:
            if all(abs(r["t"] - k["t"]) >= 0.75 for k in keep):
                keep.append(r)
            if len(keep) >= w.get("n", 4):
                break
        outl = []
        for k, r in enumerate(keep):
            name = f"{w['id']}_{k}.jpg"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{r['t']:.3f}", "-i", video, "-frames:v", "1",
                            "-q:v", "2", os.path.join(out, name)], check=True)
            with Image.open(os.path.join(out, name)) as im:  # a small copy for the editor's picker
                im.thumbnail((640, 640)); im.convert("RGB").save(os.path.join(out, name.replace(".jpg", ".thumb.jpg")), quality=82)
            f = r["face"]
            outl.append({"file": name, "t": r["t"], "score": r["score"], "who": r["who"],
                         "face": {k2: round(f[k2], 4) for k2 in ("x", "y", "w", "h")}})
        result[w["id"]] = outl
    print(json.dumps({"windows": result}))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
