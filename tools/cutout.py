"""cutout.py <in-image> <out.png> -> the person (or main subject) on a transparent background.
Apple Vision foreground masking (macOS 14+), on-device. Exits 2 if nothing was found."""
import sys

import Quartz
import Vision
from Foundation import NSURL


def main(src_path, dst_path):
    src = Quartz.CGImageSourceCreateWithURL(NSURL.fileURLWithPath_(src_path), None)
    if src is None:
        sys.exit(1)
    img = Quartz.CGImageSourceCreateImageAtIndex(src, 0, None)
    req = Vision.VNGenerateForegroundInstanceMaskRequest.alloc().init()
    handler = Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(img, {})
    ok, err = handler.performRequests_error_([req], None)
    res = req.results()
    if not ok or not res:
        sys.exit(2)
    obs = res[0]
    buf, err = obs.generateMaskedImageOfInstances_fromRequestHandler_croppedToInstancesExtent_error_(obs.allInstances(), handler, True, None)
    if buf is None:
        sys.exit(2)
    ci = Quartz.CIImage.imageWithCVPixelBuffer_(buf)
    ctx = Quartz.CIContext.contextWithOptions_(None)
    cs = Quartz.CGColorSpaceCreateWithName(Quartz.kCGColorSpaceSRGB)
    ctx.writePNGRepresentationOfImage_toURL_format_colorSpace_options_error_(ci, NSURL.fileURLWithPath_(dst_path), Quartz.kCIFormatRGBA8, cs, {}, None)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
