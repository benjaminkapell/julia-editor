"""build.py <work-dir> <out.mp4> — one emotional BTA moment cut in the look of The Diary of a CEO's Mark Cuban clip
(Ben, 2026-10-27: "das will ich jetzt einmal nachbauen ... in dem landscape aspect ratio"). A one-off prototype, not
part of the editor yet: Michael Berrer (episode xhs8YJFApu8) on crying alone in hotel rooms.

The look, measured frame by frame on the DOAC clip (scratchpad analysis, 2026-10-27):
  - 4:3 (1440x1080), 30 fps, a cut about every 3 s, always in a pause between sentences, never on the music's beat
  - interview shots dark and warm; B-roll grainy, soft and faded; key lines alone on grey paper in cobalt blue
  - captions: lower case, a narrow sans, words pop in one by one and build a phrase, next to the face (not at the
    bottom); colour follows the picture (white on the interview, pastel on B-roll, blue on paper, the host his own)
  - the last line stays on the face without a cut, then a silent beat; a quiet minor-key piano bed under it all
  - only branding: a small logo bottom left

work-dir holds raw.mp4 (the section 1095-1330 s of the episode), words.json (mlx-whisper, word timestamps),
broll/*.mp4 (Mixkit, free licence), music.mp3 (Mixkit "Piano Reflections", E minor) and logo.png (white BTA logo).
"""
import json
import os
import re
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FPS = 1440, 1080, 30
WORK, OUT = sys.argv[1], sys.argv[2]
TMP = os.path.join(WORK, "build")
os.makedirs(TMP, exist_ok=True)
RAW = os.path.join(WORK, "raw.mp4")

# the spoken parts, in seconds of raw.mp4: whole sentences only (Ben's rule: never cut spoken words)
SEGS = [(83.94, 89.10),    # über Angst und Trauer haben wir nie geredet. Es gab unzählige Stunden ... geheult habe.
        (89.30, 109.62),   # Aber nicht, weil ich verloren habe ... Super, ist ja toll hier.
        (128.80, 147.85)]  # Mark: Wie einsam ist denn das Leben als Tennisprofi? ... nicht mit meiner Frau, mit niemandem.
HOLD = 1.6  # the silent beat at the end (music only)


def o(src):
    """raw.mp4 time -> output time"""
    t = 0.0
    for a, b in SEGS:
        if a - 0.05 <= src <= b + 0.2:
            return round(t + src - a, 3)
        t += b - a
    raise ValueError(src)


SPOKEN = sum(b - a for a, b in SEGS)
TOTAL = round(SPOKEN + HOLD, 3)

# crops of the 1920x1080 episode (x, y, w, h); text anchor (centre x, centre y), max width, font size.
# No crop reaches past x 1645: the episode's own BTA logo sits in its top right corner.
CROPS = {
    "bm": ((72, 0, 1440, 1080), (380, 450), 650, 104),     # Berrer, medium: face right, words left
    "bc": ((640, 103, 1000, 750), (1080, 470), 660, 104),    # Berrer, close: face left, words right
    "bt": ((650, 130, 960, 720), None, 0, 0),               # Berrer, tight: the silent end
    "wide": ((205, 0, 1440, 1080), (720, 560), 900, 100),   # both at the table
    "mark": ((150, 0, 1440, 1080), (750, 870), 760, 104),   # Mark, close: on his dark jumper (the wall is white)
}
WHITE, GREEN, BLUE, LAVENDER, COBALT = (255, 255, 255), (2, 229, 118), (176, 214, 255), (206, 192, 255), (36, 64, 166)

# the shots: (out start, kind, what); each runs until the next one starts
SHOTS = [
    (0.0, "cam", dict(crop="bm", src=83.94)),
    (o(85.75), "cam", dict(crop="bc", src=85.75)),                     # es gab unzählige stunden ...
    (o(89.30), "cam", dict(crop="bm", src=89.30)),                     # aber nicht, weil ich verloren habe
    (o(91.00), "broll", dict(file="beijing", at=0.4, color=BLUE)),     # sondern weil ich war gerade in beijing ...
    (o(94.04), "broll", dict(file="shanghai", at=0.5, color=BLUE)),    # und musste zehn tage in beijing und shanghai bleiben
    (o(97.12), "cam", dict(crop="bc", src=97.12)),                     # bis zu meinem nächsten match
    (o(98.50), "broll", dict(file="family", at=6.0, color=LAVENDER)),  # meine family war aber daheim und meine freunde
    (o(101.50), "card", dict()),                                       # das hat mich unglaublich traurig gemacht
    (o(103.40), "broll", dict(file="phone", at=2.0, color=BLUE)),      # und dann hat man telefoniert
    (o(104.62), "cam", dict(crop="wide", src=104.62)),                 # (also) und wie geht's dir? ... super, ist ja toll hier
    (o(128.94), "cam", dict(crop="mark", src=128.94, color=GREEN)),    # wie einsam ist denn das leben als tennisprofi?
    (o(131.44), "cam", dict(crop="bm", src=131.44)),                   # (he thinks) also ich finde durchaus
    (o(133.70), "broll", dict(file="lonely", at=3.0, color=LAVENDER)), # dass da sehr viel einsamkeit ist
    (o(135.16), "broll", dict(file="crowd", at=2.0, color=BLUE)),      # und menschen sind nun mal soziale wesen
    (o(137.68), "card", dict()),                                       # und das hat mir manchmal schon wehgetan ...
    (o(142.20), "cam", dict(crop="bc", src=142.20)),                   # und da habe ich aber mit niemandem drüber geredet ...
    (round(SPOKEN, 3), "cam", dict(crop="bt", src=131.45, speed=0.4)), # the silent beat
]
SHOTS = [(a, SHOTS[i + 1][0] if i + 1 < len(SHOTS) else TOTAL, k, d) for i, (a, k, d) in enumerate(SHOTS)]

CAM_LOOK = ("eq=contrast=1.07:brightness=-0.045:saturation=0.8:gamma=0.95,"
            "colorbalance=rs=0.04:bs=-0.03:rm=0.03:bm=-0.02,curves=all='0/0 0.5/0.46 1/0.88',vignette=angle=PI/4.2")
FILM_LOOK = ("eq=saturation=0.68:contrast=0.88:brightness=0.01,curves=all='0/0.07 0.5/0.5 1/0.9',"
             "colorbalance=rs=0.05:gs=0.03:bs=-0.06,gblur=sigma=0.9,noise=alls=16:allf=t+u,vignette=angle=PI/4")
ENC = ["-c:v", "libx264", "-crf", "14", "-preset", "fast", "-pix_fmt", "yuv420p", "-an"]


def ff(*args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


def frames(a, b):
    return round(b * FPS) - round(a * FPS)


def paper():
    """light grey paper with fine horizontal fibres (the DOAC cards)"""
    rng = np.random.default_rng(7)
    base = np.full((H, W), 214.0)
    base += rng.normal(0, 2.2, (H, 1)) + rng.normal(0, 1.2, (H, W))           # streaks + grain
    base += np.convolve(rng.normal(0, 1.5, W), np.ones(40) / 40, "same")[None, :]  # soft blotches
    yy, xx = np.mgrid[0:H, 0:W]
    base -= 10 * (((xx - W / 2) / W) ** 2 + ((yy - H / 2) / H) ** 2)           # faint vignette
    rgb = np.stack([base, base, base + 3], -1).clip(0, 255).astype(np.uint8)
    path = os.path.join(TMP, "paper.png")
    Image.fromarray(rgb).save(path)
    return path


def build_shots():
    card = paper()
    parts = []
    for i, (a, b, kind, d) in enumerate(SHOTS):
        n, f = frames(a, b), os.path.join(TMP, f"shot{i:02d}.mp4")
        if kind == "cam":
            x, y, w, h = CROPS[d["crop"]][0]
            sp = d.get("speed", 1)
            vf = f"setpts={1 / sp}*PTS,fps={FPS},crop={w}:{h}:{x}:{y},scale={W}:{H}:flags=lanczos,{CAM_LOOK}"
            ff("-ss", str(d["src"]), "-i", RAW, "-vf", vf, "-frames:v", str(n), *ENC, f)
        elif kind == "broll":
            vf = (f"setpts=1.15*PTS,fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
                  f"{FILM_LOOK}")  # a little slower: calmer
            ff("-ss", str(d["at"]), "-i", os.path.join(WORK, "broll", d["file"] + ".mp4"), "-vf", vf, "-frames:v", str(n), *ENC, f)
        else:
            ff("-loop", "1", "-framerate", str(FPS), "-i", card, "-vf", "noise=alls=5:allf=t", "-frames:v", str(n), *ENC, f)
        got = int(subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v", "-show_entries",
                                  "stream=nb_read_frames", "-of", "csv=p=0", f], capture_output=True, text=True).stdout)
        assert got == n, (i, got, n)
        parts.append(f)
    lst = os.path.join(TMP, "list.txt")
    open(lst, "w").write("".join(f"file '{p}'\n" for p in parts))
    base = os.path.join(TMP, "base.mp4")
    ff("-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", base)
    return base


def build_audio():
    pieces = []
    for i, (a, b) in enumerate(SEGS):
        p = os.path.join(TMP, f"voice{i}.wav")
        ff("-ss", str(a), "-to", str(b), "-i", RAW, "-vn", "-ac", "2", "-ar", "48000",
           "-af", f"afade=in:d=0.012,afade=out:st={b - a - 0.012}:d=0.012", p)
        pieces.append(p)
    voice = os.path.join(TMP, "voice.wav")
    ins = sum((["-i", p] for p in pieces), [])
    ff(*ins, "-f", "lavfi", "-t", str(HOLD), "-i", "anullsrc=r=48000:cl=stereo",
       "-filter_complex", f"{''.join(f'[{i}:a]' for i in range(len(pieces) + 1))}concat=n={len(pieces) + 1}:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11",
       "-ar", "48000", voice)
    mix = os.path.join(TMP, "mix.wav")
    ff("-i", voice, "-i", os.path.join(WORK, "music.mp3"), "-filter_complex",
       f"[1:a]atrim=0:{TOTAL},asetpts=N/SR/TB,aresample=48000,loudnorm=I=-23:TP=-6,afade=in:d=1.5,afade=out:st={TOTAL - 1.2}:d=1.2[m];"
       f"[0:a][m]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.89", "-ar", "48000", mix)
    return mix


# ---- captions -------------------------------------------------------------------------------------------------
# DOAC's captions: a Helvetica squeezed narrow with tight letters (Helvetica Neue Regular at 78 % width matched it)
FONT, SQUEEZE, TRACK = ("/System/Library/Fonts/HelveticaNeue.ttc", 0), 0.78, -0.045


class Type:
    def __init__(self, size):
        self.f, self.size = ImageFont.truetype(FONT[0], size, index=FONT[1]), size

    def width(self, text):
        return sum(self.f.getlength(c) + TRACK * self.size for c in text) * SQUEEZE

    def mask(self, text):
        """the text as an L image: drawn letter by letter (tight tracking), then squeezed; fixed height so the line
        never jumps while it grows"""
        s = self.size
        im = Image.new("L", (int(sum(self.f.getlength(c) for c in text) + s), int(s * 1.5)))
        d, x = ImageDraw.Draw(im), s * 0.1
        for c in text:
            d.text((x, s * 0.15), c, font=self.f, fill=255)
            x += self.f.getlength(c) + TRACK * s
        im = im.resize((max(1, int(im.width * SQUEEZE)), im.height), Image.LANCZOS)
        bb = im.getbbox() or (0, 0, 1, 1)
        return im.crop((bb[0], 0, bb[2], im.height))
FIX = {"treu": "traurig"}  # Whisper heard "treu"; he says "traurig" (YouTube's captions agree)
EXTRA = [(104.68, 104.98, "also")]  # a soft "also" Whisper's word list skipped (YouTube's captions have it)


def clean(w):
    w = w.strip().lower()
    end = w[-1:] if w[-1:] in ",.?!" else ""
    w = re.sub(r"[^\wäöüß'-]", "", w)
    return FIX.get(w, w), end


def shot_at(t):
    return next(s for s in SHOTS if s[0] <= t < s[1])


def style(shot):
    a, b, kind, d = shot
    if kind == "cam":
        _, anchor, maxw, size = CROPS[d["crop"]]
        return anchor, maxw, size, d.get("color", WHITE), True
    if kind == "broll":
        return (W // 2, H // 2), 1100, 104, d["color"], True
    return (W // 2, H // 2), 1200, 128, COBALT, False


def phrases():
    r = json.load(open(os.path.join(WORK, "words.json")))
    words = []
    for s in r["segments"]:
        for w in s["words"]:
            if any(a - 0.05 <= w["start"] <= b for a, b in SEGS):
                text, end = clean(w["word"])
                if text:
                    words.append({"t": o(w["start"]), "e": o(min(w["end"], next(b for a, b in SEGS if a - 0.05 <= w["start"] <= b))), "w": text, "end": end})
    words += [{"t": o(a), "e": o(b), "w": w, "end": ""} for a, b, w in EXTRA]
    words.sort(key=lambda w: w["t"])
    # a chunk: one shot, up to a sentence mark or a pause; a word just before a cut belongs to the next shot
    chunks = []
    for w in words:
        sh = shot_at(min(w["t"] + 0.15, TOTAL - 0.01))
        last = chunks[-1][1] if chunks else None
        # a comma ends a chunk once it has 3 words ("schade, mensch, verloren." stays one line)
        mark = last and (last[-1]["end"] in ".?!" and last[-1]["end"] or (last[-1]["end"] == "," and len(last) >= 3))
        if not chunks or chunks[-1][0] != sh or mark or w["t"] - last[-1]["e"] > 0.5:
            chunks.append((sh, []))
        chunks[-1][1].append(w)
    out = []
    for sh, ws in chunks:
        anchor, maxw, size, color, shadow = style(sh)
        font = Type(size)
        for line in balanced(ws, font, maxw):
            out.append({"shot": sh, "words": line, "anchor": anchor, "font": font, "color": color, "shadow": shadow})
    for i, p in enumerate(out):
        nxt = out[i + 1]["words"][0]["t"] if i + 1 < len(out) else TOTAL
        p["until"] = min(nxt, p["shot"][1], p["words"][-1]["e"] + 1.0)
    return out


def balanced(ws, font, maxw):
    """the chunk in as few lines as fit (at most 6 words each), the lines about equally wide and no word left alone
    when it can be helped ("es gab / unzählige stunden", never "... unzählige / stunden")"""
    n = len(ws)
    width = lambda i, j: font.width(" ".join(x["w"] for x in ws[i:j]))
    for k in range(max(1, -(-n // 6)), n + 1):
        target = width(0, n) / k
        best = {(0, 0): (0, [])}
        for lines in range(1, k + 1):
            for j in range(1, n + 1):
                for i in range(j):
                    if (i, lines - 1) not in best or j - i > 6 or width(i, j) > maxw:
                        continue
                    c = best[(i, lines - 1)][0] + (width(i, j) - target) ** 2 + (90000 if j - i == 1 and n > 1 else 0)
                    if (j, lines) not in best or c < best[(j, lines)][0]:
                        best[(j, lines)] = (c, best[(i, lines - 1)][1] + [(i, j)])
        if (n, k) in best:
            return [ws[i:j] for i, j in best[(n, k)][1]]
    return [[w] for w in ws]


def layer(p, n, cache={}):
    """the phrase's first n words as an RGBA patch and where it goes"""
    key = (id(p), n)
    if key not in cache:
        text = " ".join(w["w"] for w in p["words"][:n])
        m = p["font"].mask(text)
        pad = 30
        img = Image.new("RGBA", (m.width + 2 * pad, m.height + 2 * pad), (0, 0, 0, 0))
        if p["shadow"]:
            for blur, alpha, dy in ((10, 170, 4), (2, 90, 1)):  # a soft glow plus a tight edge: readable on a busy wall
                sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
                sh.paste((0, 0, 0, alpha), (pad, pad + dy), m)
                img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(blur)))
        fg = Image.new("RGBA", img.size, (0, 0, 0, 0))
        fg.paste(p["color"] + (255,), (pad, pad), m)
        img = Image.alpha_composite(img, fg)
        cx, cy = p["anchor"]
        # centred on the anchor; the line keeps its middle while it grows (as in the original)
        cache[key] = (img, (int(cx - img.width / 2), int(cy - img.height / 2)))
    return cache[key]


def logo_patch():
    lg = Image.open(os.path.join(WORK, "logo.png")).convert("RGBA")
    h = 84
    lg = lg.resize((round(lg.width * h / lg.height), h), Image.LANCZOS)
    a = np.array(lg)
    light, dark = a.copy(), a.copy()
    light[..., 3] = (light[..., 3] * 0.85).astype(np.uint8)
    dark[..., :3] = 120
    dark[..., 3] = (dark[..., 3] * 0.35).astype(np.uint8)  # on paper: faint grey, as DOAC's
    return Image.fromarray(light), Image.fromarray(dark), (48, H - 48 - h)


def render(base, audio):
    ph = phrases()
    json.dump([{"at": p["words"][0]["t"], "until": p["until"], "text": " ".join(w["w"] for w in p["words"])} for p in ph],
              open(os.path.join(TMP, "captions.json"), "w"), ensure_ascii=False, indent=1)
    light, dark, lpos = logo_patch()
    n = round(TOTAL * FPS)
    dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", base, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                            "-i", audio, "-c:v", "libx264", "-crf", "17", "-preset", "medium", "-pix_fmt", "yuv420p",
                            "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", OUT], stdin=subprocess.PIPE)
    for i in range(n):
        buf = dec.stdout.read(W * H * 3)
        if len(buf) < W * H * 3:
            break
        t = (i + 0.5) / FPS
        frame = Image.frombuffer("RGB", (W, H), buf).convert("RGBA")
        p = next((p for p in ph if p["words"][0]["t"] <= t < p["until"]), None)
        if p:
            img, pos = layer(p, sum(1 for w in p["words"] if w["t"] <= t))
            frame.alpha_composite(img, pos)
        frame.alpha_composite(dark if shot_at(t)[2] == "card" else light, lpos)
        enc.stdin.write(frame.convert("RGB").tobytes())
    enc.stdin.close()
    enc.wait()
    dec.wait()


if __name__ == "__main__":
    print(f"{len(SHOTS)} shots, {TOTAL:.2f} s", file=sys.stderr)
    render(build_shots(), build_audio())
    print(OUT)
