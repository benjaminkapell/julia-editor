"""build.py <story.py> <work-dir> <out.mp4> — one emotional BTA moment cut in the look of The Diary of a CEO's Mark
Cuban clip (Ben, 2026-10-27: "das will ich jetzt einmal nachbauen ... in dem landscape aspect ratio"). A prototype, not
part of the editor yet. Each moment is a story file (stories/*.py): its spoken parts (SEGS), the silent beat at the
end (HOLD), its crops (CROPS) and its shots (shots(o, spoken)); FIX, EXTRA, LATE and DROP correct Whisper's words.

The look, measured frame by frame on the DOAC clip (scratchpad analysis, 2026-10-27):
  - 4:3 (1440x1080), 30 fps, a cut about every 3 s, always in a pause between sentences, never on the music's beat
  - interview shots dark and warm; B-roll grainy, soft and faded; key lines alone on grey paper (DOAC: cobalt blue;
    ours: BTA's dark green, Ben 2026-10-28)
  - captions: lower case, a narrow sans, words pop in one by one and build a phrase, next to the face (not at the
    bottom); colour follows the picture (white on the interview, pastel on B-roll, the host his own)
  - the last line stays on the face without a cut, then a silent beat; a quiet minor-key piano bed under it all
  - only branding: a small logo bottom left

work-dir holds raw.mp4 (the section of the episode), words.json (mlx-whisper, word timestamps), broll/*.mp4 (Mixkit,
free licence), music.mp3 (Mixkit "Piano Reflections", E minor; a story can name its own) and logo.png (white BTA logo).
"""
import json
import os
import re
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FPS = 1440, 1080, 30
STORY, WORK, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
TMP = os.path.join(WORK, "build")
os.makedirs(TMP, exist_ok=True)
RAW = os.path.join(WORK, "raw.mp4")
WHITE, GREEN, BLUE, LAVENDER = (255, 255, 255), (2, 229, 118), (176, 214, 255), (206, 192, 255)
DARK_GREEN = (18, 59, 43)  # the BTA wordmark's dark green: the words on the paper cards

S = dict(WHITE=WHITE, GREEN=GREEN, BLUE=BLUE, LAVENDER=LAVENDER)
exec(open(STORY, encoding="utf-8").read(), S)
SEGS, HOLD, CROPS = S["SEGS"], S["HOLD"], S["CROPS"]
FIX, EXTRA, LATE, DROP = S.get("FIX", {}), S.get("EXTRA", []), S.get("LATE", {}), S.get("DROP", [])
# the music bed: file in work-dir, where its start sits in the video (s), its loudness (the Diary's quiet piano: -23)
MUSIC, MUSIC_AT, MUSIC_LUFS = S.get("MUSIC", "music.mp3"), S.get("MUSIC_AT", 0.0), S.get("MUSIC_LUFS", -23)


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
SHOTS = S["shots"](o, SPOKEN)
if "MUSIC_HIT" in S:  # (raw.mp4 s, track s): that moment of the music lands on that word
    MUSIC_AT = round(o(S["MUSIC_HIT"][0]) - S["MUSIC_HIT"][1], 3)
    assert MUSIC_AT >= 0, MUSIC_AT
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
                  f"{FILM_LOOK}" + (f",eq=brightness={-d['dim']}:gamma=0.92" if d.get("dim") else ""))  # a little slower: calmer; dim: a bright clip toned down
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
    ff("-i", voice, "-i", os.path.join(WORK, MUSIC), "-filter_complex",
       f"[1:a]atrim=0:{TOTAL - MUSIC_AT},asetpts=N/SR/TB,aresample=48000,loudnorm=I={MUSIC_LUFS}:TP=-6,afade=in:d=1.5,"
       f"adelay={round(MUSIC_AT * 1000)}:all=1,afade=out:st={TOTAL - 1.2}:d=1.2[m];"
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

def clean(w):
    w = w.strip().lower()
    end = w[-1:] if w[-1:] in ",.?!" else ""
    w = re.sub(r"[^\wäöüß'-]", "", w)
    return FIX.get(w, w), end


def shot_at(t):
    return next((s for s in SHOTS if s[0] <= t < s[1]), SHOTS[-1])  # the last frame can end on TOTAL


def style(shot):
    a, b, kind, d = shot
    if kind == "cam":
        _, anchor, maxw, size = CROPS[d["crop"]]
        return anchor, maxw, size, d.get("color", WHITE), True
    if kind == "broll":
        return d.get("anchor", (W // 2, H // 2)), d.get("maxw", 1100), 104, d["color"], True
    return (W // 2, H // 2), 1200, 128, DARK_GREEN, False


def phrases():
    r = json.load(open(os.path.join(WORK, "words.json")))
    words = []
    for s in r["segments"]:
        for w in s["words"]:
            if any(a - 0.05 <= w["start"] <= b for a, b in SEGS) and not any(abs(w["start"] - d) < 0.02 for d in DROP):
                text, end = clean(w["word"])
                if text:
                    late = next((v for k, v in LATE.items() if abs(k - w["start"]) < 0.02), None)
                    e = o(min(w["end"], next(b for a, b in SEGS if a - 0.05 <= w["start"] <= b)))
                    words.append({"t": o(late or w["start"]), "e": max(e, o(late or w["start"])), "w": text, "end": end})
    words += [{"t": o(a), "e": o(b), "w": w, "end": ""} for a, b, w in EXTRA]
    words.sort(key=lambda w: w["t"])
    # a chunk: one shot, up to a sentence mark or a pause; a word just before a cut belongs to the next shot; a shot
    # marked keep is one chunk ("vier, drei, zwei, eins." builds on one card)
    chunks = []
    for w in words:
        sh = shot_at(min(w["t"] + 0.15, TOTAL - 0.01))
        last = chunks[-1][1] if chunks else None
        # a comma ends a chunk once it has 3 words ("schade, mensch, verloren." stays one line)
        mark = last and (last[-1]["end"] in ".?!" and last[-1]["end"] or (last[-1]["end"] == "," and len(last) >= 3))
        keep = sh[3].get("keep")
        if not chunks or chunks[-1][0] != sh or not keep and (mark or w["t"] - last[-1]["e"] > 0.5):
            chunks.append((sh, []))
        chunks[-1][1].append(w)
    out = []
    for sh, ws in chunks:
        anchor, maxw, size, color, shadow = style(sh)
        font = Type(size)
        counts = sh[3].get("lines")  # a card can set its own line breaks (words per line), e.g. at the commas
        cut = [sum(counts[:i]) for i in range(len(counts) + 1)] if counts and sum(counts) == len(ws) else None
        if cut:  # its longest line still has to fit: the type gets smaller instead
            widest = max(font.width(" ".join(x["w"] for x in ws[a:b])) for a, b in zip(cut, cut[1:]))
            font = Type(int(size * maxw / widest)) if widest > maxw else font
        for line in ([ws[a:b] for a, b in zip(cut, cut[1:])] if cut else balanced(ws, font, maxw)):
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
    maxw = max([maxw] + [width(i, i + 1) for i in range(n)])  # a word wider than the column ("gedankenexperiment") gets its own line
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
