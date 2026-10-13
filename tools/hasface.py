"""hasface.py <image> -> prints how many faces Apple Vision finds (person images must show a person)."""
import sys

import Quartz
import Vision
from Foundation import NSURL

src = Quartz.CGImageSourceCreateWithURL(NSURL.fileURLWithPath_(sys.argv[1]), None)
img = Quartz.CGImageSourceCreateImageAtIndex(src, 0, None) if src else None
if img is None:
    print(0)
    sys.exit(0)
req = Vision.VNDetectFaceRectanglesRequest.alloc().init()
Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(img, {}).performRequests_error_([req], None)
print(len(req.results() or []))
