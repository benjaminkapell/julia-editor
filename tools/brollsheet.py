"""brollsheet.py <video> <out dir> <from> <to> <step> [x0 x1] — contact sheets of a downloaded B-roll video for Claude
(lib/broll.mjs), every frame labelled with its second in the video.

Without x0/x1: the whole 16:9 picture, small (the first look over a whole highlight video, or one scene up close).
With x0 x1: the 9:16 crop the clip would show (x = where the subject is across the picture, 0..1, moving from x0 at
<from> to x1 at <to>), the check that the player stays in frame.
Prints [{"file": ..., "from": s, "to": s}] as JSON.
"""
import json
import os
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw, ImageFont

video, out, a, b, step = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5])
crop = (float(sys.argv[6]), float(sys.argv[7])) if len(sys.argv) > 7 else None
os.makedirs(out, exist_ok=True)

if crop:
    x0, x1 = crop
    x = f"({x0}+{x1 - x0}*min(1\\,t/{max(b - a, 0.01)}))"
    vf = f"crop=trunc(ih*9/16/2)*2:ih:max(0\\,min(iw-ih*9/16\\,iw*{x}-ih*9/32)):0,scale=216:384,fps=1/{step}"
    cols, rows = 8, 2
else:
    vf = f"fps=1/{step},scale=360:-2"
    cols, rows = 5, 6

with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(a), "-to", str(b), "-i", video, "-an", "-vf", vf, "-q:v", "4",
                    os.path.join(tmp, "f_%05d.jpg")], check=True)
    frames = sorted(f for f in os.listdir(tmp) if f.endswith(".jpg"))
    try:
        font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 18)
    except OSError:
        font = ImageFont.load_default()
    sheets, per = [], cols * rows
    for n in range(0, len(frames), per):
        group = frames[n:n + per]
        ims = [Image.open(os.path.join(tmp, f)).convert("RGB") for f in group]
        w, h = ims[0].size
        S = Image.new("RGB", (cols * (w + 4), ((len(ims) + cols - 1) // cols) * (h + 4)), "white")
        d = ImageDraw.Draw(S)
        times = []
        for i, im in enumerate(ims):
            t = a + (n + i) * step
            times.append(t)
            px, py = (i % cols) * (w + 4), (i // cols) * (h + 4)
            S.paste(im, (px, py))
            label = f"{t:.1f}s"
            d.rectangle([px, py, px + 9 * len(label) + 8, py + 24], fill="black")
            d.text((px + 4, py + 2), label, fill="yellow", font=font)
        f = os.path.join(out, f"sheet_{a:.1f}_{len(sheets):02d}.jpg")
        S.save(f, quality=80)
        sheets.append({"file": f, "from": round(times[0], 2), "to": round(times[-1], 2)})
print(json.dumps(sheets))
