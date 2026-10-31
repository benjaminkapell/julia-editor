"""slidestills.py <video> <out-dir> < windows.json -> JSON {windows: {id: [still...]}}, the best stills for slides.

windows.json: [{"id", "s", "e", "who": "guest"|"host"|"any", "n", "frame": "close"|"wide"}] in seconds of <video>.
Per window: frames at 4/s, Apple Vision finds the faces and rates each one (face capture quality: sharp, eyes open,
facing the camera, well lit). The n best (at least 0.75 s apart) are saved at the video's full size as
<out-dir>/<id>_<k>.jpg. Each still: {file, t, score, face: {x, y, w, h} (0..1, top-left origin), who}.

Guest or host: Apple Vision's image feature print of each face (a 768-number description of the crop) tells people
apart: same person about 0.2-0.7 apart, Mark vs a guest 0.8-0.95 (Beate Wagner episode, 2026-10-31; shirt colours
failed when both wore dark shirts, Trapp). All faces of the moment fall into two groups (two medoids); the group
nearer to Mark's reference faces (assets/mark-face.json) is Mark. Every face in a frame is labelled, so a remote
interview with both webcams side by side shows the guest's half (Jakob Johnson, Ben 2026-10-31: "hier muss man den
Gast sehen, nicht Mark"); the still then carries that half as "tile" and the crop stays inside it.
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
    """every face (up to 3, with Vision's capture quality) and the feature print of each"""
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
    out = sorted(out, key=lambda f: -f["w"] * f["h"])[:3]
    W, H = Quartz.CGImageGetWidth(img), Quartz.CGImageGetHeight(img)
    for f in out:
        rect = Quartz.CGRectMake(max(0, (f["x"] - 0.2 * f["w"]) * W), max(0, (f["y"] - 0.2 * f["h"]) * H), f["w"] * 1.4 * W, f["h"] * 1.4 * H)
        crop = Quartz.CGImageCreateWithImageInRect(img, rect)
        fp = Vision.VNGenerateImageFeaturePrintRequest.alloc().init()
        Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(crop, {}).performRequests_error_([fp], None)
        o = (fp.results() or [None])[0]
        f["vec"] = np.frombuffer(bytes(o.data()), dtype=np.float32 if o.elementType() == 1 else np.float64) if o else None
    return out


def dist(a, b):
    return float(np.linalg.norm(a - b))


def medoid(vs):
    vs = vs[:: max(1, len(vs) // 40)]  # at most ~40
    return min(vs, key=lambda a: sum(dist(a, b) for b in vs))


# Mark's face from three episodes (Beate Wagner studio, Kevin Trapp hotel, Jakob Johnson webcam), for telling him
# apart from the guest when both are in the picture side by side (remote interviews)
MARK = [np.array(v, dtype=np.float32) for v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "mark-face.json")))]


def label(rows, wins):
    """sets f["who"] = "guest" | "host" on every face of the moment.
    - Two webcams side by side (a remote interview, a hard seam down the middle): of the two faces of a frame, the one
      nearer to Mark's reference faces is Mark. Compared within one frame, so the backgrounds weigh the same.
    - Everything else: a face is Mark when its look (faces within 0.7) is common in Mark's question windows and rare
      in the guest's windows. Same person is 0.2-0.7 apart, two people 0.8-0.95; one global split into two groups
      split Trapp's two camera angles instead of Trapp and Mark (2026-10-31), and Mark's reference alone took Berrer
      for Mark (the print sees the background too).
    - No question window (quotes): the guest is the look on screen most while the guest speaks (in at least 30 % of
      those frames); any other face is not the guest (Mark listening, a two-shot). Mark's reference alone failed here:
      Berrer's and Michelsen's last slides showed Mark (2026-10-31)."""
    dm = lambda v: min(dist(v, m) for m in MARK)
    for rs in rows.values():
        for r in rs:
            for f in r["faces"]:
                f["who"] = "guest"
            fs = [f for f in r["faces"] if f["vec"] is not None]
            if r["seam"] and len(fs) >= 2:
                r["split"] = True
                mark = min(fs[:2], key=lambda f: dm(f["vec"]))
                mark["who"] = "host"
    kind = {w["id"]: ("host" if w.get("who") == "host" else "guest" if w.get("frame") != "wide" else None) for w in wins}
    G = [f["vec"] for i, rs in rows.items() if kind.get(i) == "guest" for r in rs if not r.get("split") for f in r["faces"] if f["vec"] is not None]
    Hs = [f["vec"] for i, rs in rows.items() if kind.get(i) == "host" for r in rs if not r.get("split") for f in r["faces"] if f["vec"] is not None]
    share = lambda v, S: sum(1 for u in S if dist(v, u) < 0.7) / len(S) if S else 0.0
    for rs in rows.values():
        for r in rs:
            if r.get("split"):
                continue
            for f in r["faces"]:
                v = f["vec"]
                if v is None or not G:
                    continue
                sg = share(v, G)
                if len(Hs) >= 3:
                    sh = share(v, Hs)
                    f["who"] = "host" if sh > sg or (sg < 0.1 and sh < 0.1) else "guest"
                else:  # the guest is who is on screen most while the guest speaks
                    f["who"] = "guest" if sg >= 0.3 else "host"


def sharpness(im, f):
    W, H = im.size
    box = (int(f["x"] * W), int(f["y"] * H), int((f["x"] + f["w"]) * W), int((f["y"] + f["h"]) * H))
    g = im.crop(box).convert("L").resize((128, 128))
    return ImageStat.Stat(g.filter(ImageFilter.FIND_EDGES)).var[0]


def seam(im):
    """a remote interview's hard edge down the middle (two webcams side by side), not a studio two-shot"""
    a = np.asarray(im.convert("L"), dtype=np.float32)
    m = a.shape[1] // 2
    edge = np.abs(a[:, m - 3:m + 3].astype(np.float32)[:, 1:] - a[:, m - 3:m + 3][:, :-1]).mean(axis=0).max()
    near = np.abs(np.diff(a[:, m - 80:m - 20], axis=1)).mean()
    return edge > 4 * max(near, 1.0)


def frames(video, s, e, d):
    subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{s:.2f}", "-to", f"{e:.2f}", "-i", video, "-vf",
                    f"fps={FPS},scale=1280:-2", "-q:v", "3", os.path.join(d, "f_%04d.jpg")], check=True)
    return sorted(os.path.join(d, f) for f in os.listdir(d) if f.endswith(".jpg"))


def main(video, out):
    wins = json.load(sys.stdin)
    os.makedirs(out, exist_ok=True)
    seen = {}  # window id -> [{t, faces, im}]
    for w in wins:
        s, e = max(0.0, w["s"]), w["e"]
        with tempfile.TemporaryDirectory() as d:
            rows = []
            for i, p in enumerate(frames(video, s, e, d)):
                fs = vision(p)
                if not fs:
                    continue
                im = Image.open(p)
                for f in fs:
                    f["sharp"] = sharpness(im, f)
                rows.append({"t": round(s + i / FPS, 2), "faces": fs, "seam": len(fs) > 1 and seam(im)})
            seen[w["id"]] = rows
        print(f"PROGRESS {len(seen)}/{len(wins)}", file=sys.stderr, flush=True)

    label(seen, wins)

    result = {}
    for w in wins:
        want = w.get("who", "any")
        pool = []
        for r in seen[w["id"]]:
            # the person this window wants (the biggest face of them); a remote interview has both side by side
            mine = [f for f in r["faces"] if want == "any" or f["who"] == want]
            if not mine:
                continue
            f = mine[0]
            others = [o for o in r["faces"] if o is not f]
            # side by side: two faces of about the same size in opposite halves -> the crop stays in this one's half
            split = bool(r.get("split")) and any((o["x"] + o["w"] / 2 < 0.5) != (f["x"] + f["w"] / 2 < 0.5) for o in others)
            tile = ({"x0": 0.0, "x1": 0.5} if f["x"] + f["w"] / 2 < 0.5 else {"x0": 0.5, "x1": 1.0}) if split else None
            pool.append({"t": r["t"], "face": f, "faces": len(r["faces"]), "split": split, "tile": tile, "sharp": f["sharp"], "who": f["who"]})
        if not pool:  # nobody of the wanted kind: the best frames of whoever is there
            pool = [{"t": r["t"], "face": r["faces"][0], "faces": len(r["faces"]), "split": False, "tile": None, "sharp": r["faces"][0]["sharp"], "who": r["faces"][0].get("who", "?")} for r in seen[w["id"]]]
        mx = max([r["sharp"] for r in pool] or [1]) or 1
        for r in pool:
            f = r["face"]
            if w.get("frame") == "wide":  # a full-height portrait: a medium shot with room above the head
                size = max(0.0, 1 - abs(f["h"] - 0.17) / 0.17)
            else:  # a close-up is worth more, up to about a third of the picture's height
                size = min(1.0, f["h"] / 0.32)
            r["score"] = round(f["q"] * 0.6 + size * 0.25 + (r["sharp"] / mx) * 0.15 - (0.1 if r["faces"] > 1 and not r["split"] else 0), 4)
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
            outl.append({"file": name, "t": r["t"], "score": r["score"], "who": r["who"], "tile": r["tile"],
                         "face": {k2: round(f[k2], 4) for k2 in ("x", "y", "w", "h")}})
        result[w["id"]] = outl
    print(json.dumps({"windows": result}))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
