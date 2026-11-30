"""portrait.py <video> <out.jpg> [start] [end] — the best still of the speaker's face for the round name-card portrait.

Ben, 2026-11-30 (Michael Sack's name card: mouth open mid-word, face small): the portrait is no longer a frame from the
longest pause. Every 0.2 s of the clip is scored with macOS Vision:
  - face capture quality (VNDetectFaceCaptureQualityRequest, Apple's "best photo of this face" score: sharp, lit, frontal)
  - mouth closed (inner lips height as a share of the face height; talking mouths are punished hard)
  - both eyes open (eye height / eye width; blinks are thrown out)
  - a closed-mouth smile wins a little (outer lips wider than usual for this face)
  - the face looking into the camera (yaw, roll)
The best frame is written as a JPEG; stdout is JSON {at, face:{x,y,w,h} (top-left origin, share of the frame), score}.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import Quartz
import Vision
from Foundation import NSURL

STEP = 0.2


def cgimage(path):
    src = Quartz.CGImageSourceCreateWithURL(NSURL.fileURLWithPath_(str(path)), None)
    return Quartz.CGImageSourceCreateImageAtIndex(src, 0, None)


def spread(region, axis):
    if region is None or not region.pointCount():
        return 0.0
    pts = region.normalizedPoints()
    vals = [(pts[i].x if axis == "x" else pts[i].y) for i in range(region.pointCount())]
    return max(vals) - min(vals)


def judge(path):
    img = cgimage(path)
    land = Vision.VNDetectFaceLandmarksRequest.alloc().init()
    qual = Vision.VNDetectFaceCaptureQualityRequest.alloc().init()
    h = Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(img, {})
    h.performRequests_error_([land], None)
    faces = list(land.results() or [])
    if not faces:
        return None
    f = max(faces, key=lambda r: r.boundingBox().size.width)  # the speaker = the biggest face
    qual.setInputFaceObservations_([f])
    h.performRequests_error_([qual], None)
    q = (qual.results() or [None])[0]
    quality = float(q.faceCaptureQuality()) if q is not None and q.faceCaptureQuality() is not None else 0.0
    lm, b = f.landmarks(), f.boundingBox()
    if lm is None:
        return None
    mouth = spread(lm.innerLips(), "y")                      # share of the face box height
    width = spread(lm.outerLips(), "x")                      # share of the face box width
    eyes = []
    for e in (lm.leftEye(), lm.rightEye()):
        w = spread(e, "x")
        eyes.append(spread(e, "y") / w if w else 0.0)
    yaw = abs(float(f.yaw() or 0)) if f.yaw() is not None else 0.0
    roll = abs(float(f.roll() or 0)) if f.roll() is not None else 0.0
    box = {"x": b.origin.x, "y": 1 - b.origin.y - b.size.height, "w": b.size.width, "h": b.size.height}
    return {"quality": quality, "mouth": mouth, "lipw": width, "eye": min(eyes), "yaw": yaw, "roll": roll, "face": box}


def main():
    video, out = sys.argv[1], sys.argv[2]
    start = float(sys.argv[3]) if len(sys.argv) > 3 else 0.0
    end = float(sys.argv[4]) if len(sys.argv) > 4 else None
    with tempfile.TemporaryDirectory() as tmp:
        args = ["ffmpeg", "-v", "error", "-ss", f"{start:.3f}", "-i", video]
        if end is not None:
            args += ["-t", f"{max(0.5, end - start):.3f}"]
        subprocess.run(args + ["-vf", f"fps={1 / STEP:g}", "-q:v", "2", str(Path(tmp) / "f_%05d.jpg")], check=True)
        frames = sorted(Path(tmp).glob("f_*.jpg"))
        rows = []
        for i, p in enumerate(frames):
            j = judge(p)
            if j:
                j["at"] = round(start + i * STEP, 2)
                j["path"] = p
                rows.append(j)
        if not rows:
            print(json.dumps({"error": "no face"}))
            sys.exit(1)
        lipw = sorted(r["lipw"] for r in rows)[len(rows) // 2]  # this face's usual mouth width
        eye = sorted(r["eye"] for r in rows)[len(rows) // 2]     # and usual eye opening
        big = max(r["face"]["w"] for r in rows)
        for r in rows:
            s = r["quality"]
            s -= 6 * max(0.0, r["mouth"] - 0.02)                 # any visible gap between the lips costs a lot
            s -= 0.6 if r["eye"] < 0.8 * eye else 0.0            # a blink or squint (Michael at 44.4 s: eyes half shut)
            if r["mouth"] < 0.025:                               # a closed-mouth smile (Michael at 50.8 s beat a neutral face);
                s += 8 * max(0.0, r["lipw"] - lipw)              # a talking mouth is wide too, so only closed mouths count
            else:
                s -= 1.0                                         # never a frame mid-word if any closed one exists
            s -= 0.5 * max(0.0, r["yaw"] - 0.15) + 0.5 * max(0.0, r["roll"] - 0.12)
            s -= 0.3 * (1 - r["face"]["w"] / big)                # a zoomed-out moment (or a far-away face)
            r["score"] = round(s, 4)
        best = max(rows, key=lambda r: r["score"])
        Path(out).write_bytes(best["path"].read_bytes())
        print(json.dumps({"at": best["at"], "face": {k: round(v, 4) for k, v in best["face"].items()}, "score": best["score"],
                          "mouth": round(best["mouth"], 4), "quality": round(best["quality"], 3), "frames": len(rows)}))


if __name__ == "__main__":
    main()
