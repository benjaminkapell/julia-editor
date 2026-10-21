"""hasface.py <image> [--box] -> how many faces Apple Vision finds (person images must show a person).
With --box: JSON {"n", "box"} where box is the biggest face as {x, y, w, h}, 0..1 with the top-left origin
(the quote card frames its round portrait on it)."""
import json
import sys

import Quartz
import Vision
from Foundation import NSURL

src = Quartz.CGImageSourceCreateWithURL(NSURL.fileURLWithPath_(sys.argv[1]), None)
img = Quartz.CGImageSourceCreateImageAtIndex(src, 0, None) if src else None
box = "--box" in sys.argv
if img is None:
    print(json.dumps({"n": 0, "box": None}) if box else 0)
    sys.exit(0)
req = Vision.VNDetectFaceRectanglesRequest.alloc().init()
Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(img, {}).performRequests_error_([req], None)
faces = req.results() or []
if not box:
    print(len(faces))
else:
    big = max(faces, key=lambda r: r.boundingBox().size.width * r.boundingBox().size.height, default=None)
    b = big.boundingBox() if big else None
    print(json.dumps({"n": len(faces), "box": {"x": round(b.origin.x, 4), "y": round(1 - b.origin.y - b.size.height, 4),
                                                "w": round(b.size.width, 4), "h": round(b.size.height, 4)} if b else None}))
