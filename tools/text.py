"""text.py <frames-dir> <every-nth> <fps> -> JSON [{t, boxes:[{x,y,w,h,text}]}], 0..1 with top-left origin.
Apple Vision on-device text recognition: finds burned-in captions, hook boxes and the wordmark,
so overlays and half-screen graphics can keep clear of them."""
import json
import os
import sys

import Quartz
import Vision
from Foundation import NSURL


def detect(path):
    src = Quartz.CGImageSourceCreateWithURL(NSURL.fileURLWithPath_(path), None)
    img = Quartz.CGImageSourceCreateImageAtIndex(src, 0, None)
    req = Vision.VNRecognizeTextRequest.alloc().init()
    req.setRecognitionLevel_(Vision.VNRequestTextRecognitionLevelAccurate)
    req.setRecognitionLanguages_(["de-DE", "en-US"])
    req.setUsesLanguageCorrection_(False)
    handler = Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(img, {})
    handler.performRequests_error_([req], None)
    out = []
    for r in req.results() or []:
        c = r.topCandidates_(1)
        text = c[0].string() if c and len(c) else ""
        if not text.strip():
            continue
        b = r.boundingBox()
        out.append({"x": round(b.origin.x, 4), "y": round(1 - b.origin.y - b.size.height, 4), "w": round(b.size.width, 4), "h": round(b.size.height, 4), "text": text})
    return out


def main(d, every, fps):
    files = sorted(f for f in os.listdir(d) if f.endswith(".jpg"))[::every]
    out = []
    for i, f in enumerate(files):
        out.append({"t": round(i * every / fps, 3), "boxes": detect(os.path.join(d, f))})
        if i % 4 == 0 or i == len(files) - 1:
            print(f"PROGRESS {i + 1}/{len(files)}", file=sys.stderr, flush=True)  # read by the app's progress bar
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]), float(sys.argv[3]))
