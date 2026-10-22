"""facecheck.py <clip.mp4> <plan.json> -> JSON {"problems": [{"s", "e", "what"}], "checked": n}

The proof that the speaker's face is free (Ben, 2026-10-22: a half-screen graphic covered half of Nils Petersen's face,
and a clip ended on legs and the sofa). Apple Vision looks at the finished clip four times a second:
- while a half-screen graphic runs, a face must sit completely inside the free half (not cut by the seam or an edge);
- otherwise a face must be in the picture at all;
- under a full-screen graphic nothing is checked (it covers the footage).
Problems shorter than half a second are ignored (someone turning away for a moment).
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import Quartz
import Vision
from Foundation import NSURL

STEP = 0.25        # s between checks
MIN_PROBLEM = 0.5  # s a problem has to last to count
EDGE = 0.01        # a face box this close to the seam or an edge counts as cut off


def faces(path):
    src = Quartz.CGImageSourceCreateWithURL(NSURL.fileURLWithPath_(str(path)), None)
    img = Quartz.CGImageSourceCreateImageAtIndex(src, 0, None) if src else None
    if img is None:
        return []
    req = Vision.VNDetectFaceRectanglesRequest.alloc().init()
    Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(img, {}).performRequests_error_([req], None)
    out = []
    for r in req.results() or []:
        b = r.boundingBox()  # 0..1, origin bottom left
        y0 = 1 - b.origin.y - b.size.height
        if b.size.height > 0.03:
            out.append({"x0": b.origin.x, "x1": b.origin.x + b.size.width, "y0": y0, "y1": y0 + b.size.height})
    return out


def main(clip, plan_path):
    plan = json.load(open(plan_path))
    ms = [m for m in plan.get("moments", []) if m.get("approved")]
    halves = [(m["start"], m["end"], "top" if m.get("place") == "top" else "bottom") for m in ms if m.get("type") == "half"]
    covered = [(m["start"], m["end"]) for m in ms if m.get("type") == "cutaway" and m.get("place", "full") == "full"]
    bad = []
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["ffmpeg", "-v", "error", "-i", clip, "-vf", f"fps={1 / STEP},scale=540:-2", "-q:v", "3", f"{tmp}/f_%05d.jpg"], check=True)
        frames = sorted(Path(tmp).glob("f_*.jpg"))
        for i, p in enumerate(frames):
            t = i * STEP
            if any(a <= t < b for a, b in covered):
                continue
            fs = faces(p)
            half = next((h for h in halves if h[0] <= t < h[1]), None)
            if half:
                # the free half: the top one when the graphic is at the bottom, and the other way round
                lo, hi = (0.0, 0.5) if half[2] == "bottom" else (0.5, 1.0)
                inside = [f for f in fs if f["y0"] >= lo + EDGE and f["y1"] <= hi - EDGE and f["x0"] >= EDGE and f["x1"] <= 1 - EDGE]
                cut = [f for f in fs if f["y0"] < hi and f["y1"] > lo and f not in inside]
                if not inside:
                    bad.append((t, "the face is cut off by the graphic or the edge" if cut else "no face in the free half"))
            elif not fs:
                bad.append((t, "no face in the picture"))
        checked = len(frames)
    problems = []
    for t, what in bad:
        if problems and problems[-1]["what"] == what and t - problems[-1]["e"] <= STEP + 1e-6:
            problems[-1]["e"] = round(t + STEP, 2)
        else:
            problems.append({"s": round(t, 2), "e": round(t + STEP, 2), "what": what})
    return {"problems": [p for p in problems if p["e"] - p["s"] >= MIN_PROBLEM], "checked": checked}


if __name__ == "__main__":
    print(json.dumps(main(sys.argv[1], sys.argv[2]), ensure_ascii=False))
