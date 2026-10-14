"""faces.py <frames-dir> <fps> -> JSON [{t, faces:[{x,y,w,h}]}], 0..1 with top-left origin.
Apple Vision on-device face detection, no models to download."""
import json
import os
import sys

import Quartz
import Vision
from Foundation import NSURL


def detect(path):
    src = Quartz.CGImageSourceCreateWithURL(NSURL.fileURLWithPath_(path), None)
    img = Quartz.CGImageSourceCreateImageAtIndex(src, 0, None)
    req = Vision.VNDetectFaceRectanglesRequest.alloc().init()
    handler = Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(img, {})
    handler.performRequests_error_([req], None)
    out = []
    for r in req.results() or []:
        b = r.boundingBox()
        out.append({"x": round(b.origin.x, 4), "y": round(1 - b.origin.y - b.size.height, 4), "w": round(b.size.width, 4), "h": round(b.size.height, 4)})
    return out


def main(d, fps):
    files = sorted(f for f in os.listdir(d) if f.endswith(".jpg"))
    out = []
    for i, f in enumerate(files):
        out.append({"t": round(i / fps, 3), "faces": detect(os.path.join(d, f))})
        if i % 8 == 0 or i == len(files) - 1:
            print(f"PROGRESS {i + 1}/{len(files)}", file=sys.stderr, flush=True)  # read by the app's progress bar
    print(json.dumps(out))


if __name__ == "__main__":
    main(sys.argv[1], float(sys.argv[2]))
