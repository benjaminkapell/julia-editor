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

A story can also take the newer DOAC look (Ben, 2026-11-02, the Dana White clip): CAPTIONS = "wrap" puts the words
around the guest (see wrap_blocks), MUSIC = None leaves the music out, a card can carry its own text (German lines over
English speech) and a "match" shot is a text match cut (textmatchcut.app's effect: one phrase stays put while the pages
around it change 12 times a second).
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
CAPTIONS = S.get("CAPTIONS", "beside")  # beside: a phrase next to the face (the Mark Cuban clip); wrap: around it
TOOLS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools")
SFX_DIR = os.path.join(os.path.dirname(TOOLS), "assets", "sfx")
SFX = []  # (output s, file in assets/sfx, peak 0..1): the match cut's page flips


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


# ---- text match cut -------------------------------------------------------------------------------------------
# Pages of text in different looks (newspaper, typewriter, dark screen, BTA green ...), all with the focal phrase at the
# same spot on a green marker; the rest goes soft away from it. A new page every 1/12 s, a slow push in, a page flick on
# every change (textmatchcut.app's defaults: 12 cuts/s, zoom, blur, paper sound).
SUP = "/System/Library/Fonts/Supplemental/"
PAGES = [  # background, text colour, font (file, index)
    ((242, 239, 230), (34, 32, 30), (SUP + "Georgia.ttf", 0)),               # newspaper
    ((236, 230, 214), (44, 40, 34), (SUP + "Courier New.ttf", 0)),           # typewriter
    ((20, 20, 20), (222, 222, 222), ("/System/Library/Fonts/HelveticaNeue.ttc", 0)),  # a dark screen
    ((250, 250, 248), (22, 22, 22), (SUP + "Times New Roman.ttf", 0)),        # book page
    ((18, 59, 43), (236, 233, 222), ("/System/Library/Fonts/HelveticaNeue.ttc", 1)),  # BTA green
    ((255, 255, 255), (28, 28, 28), (SUP + "Arial.ttf", 0)),                  # web page
    ((229, 233, 240), (26, 32, 44), (SUP + "Baskerville.ttc", 0)),           # magazine
    ((246, 242, 225), (30, 30, 30), (SUP + "Rockwell.ttc", 0)),               # poster
]
MARKER = (2, 229, 118)  # BTA green


def match_page(style, d, rng):
    """one page: lines of the story's text, the focal phrase on a marker in the middle of the frame"""
    bg, fg, (path, idx) = style
    size = 84
    font = ImageFont.truetype(path, size, index=idx)
    im = Image.new("RGB", (W, H), bg)
    dr = ImageDraw.Draw(im)
    lead = int(size * 1.42)
    words = " ".join(rng.permutation(d["text"])).split()
    focal = d["focal"]
    fw = font.getlength(focal)
    x0, cy = W / 2 - fw / 2, H / 2
    # the focal line: text before it ends just left of it, text after it starts just right of it
    left, right = d["around"][rng.integers(len(d["around"]))]
    sp = font.getlength(" ")
    dr.text((x0 - sp - font.getlength(left), cy), left, font=font, fill=fg, anchor="lm")
    dr.text((x0 + fw + sp, cy), right, font=font, fill=fg, anchor="lm")
    # the other lines run past both edges, each starting somewhere else in the text
    for k in range(-5, 6):
        if k == 0:
            continue
        x, j = -rng.integers(40, 400), rng.integers(len(words))
        y = cy + k * lead
        while x < W:
            w = words[j % len(words)] + " "
            dr.text((x, y), w, font=font, fill=fg, anchor="lm")
            x, j = x + font.getlength(w), j + 1
    # soft away from the focal phrase (a lens's depth of field), then the marker and the phrase on top, sharp
    yy, xx = np.mgrid[0:H, 0:W]
    near = np.clip(1.6 - np.sqrt(((xx - W / 2) / (fw * 0.9 + 140)) ** 2 + ((yy - cy) / 150) ** 2), 0, 1)
    soft = np.array(im.filter(ImageFilter.GaussianBlur(4.5)), np.float32)
    im = Image.fromarray((soft + (np.array(im, np.float32) - soft) * near[..., None]).astype(np.uint8))
    dr = ImageDraw.Draw(im)
    bb = font.getbbox(focal, anchor="lm")
    pad = size * 0.16
    dr.rectangle([x0 - pad, cy + bb[1] - pad, x0 + fw + pad, cy + bb[3] + pad * 1.4], fill=MARKER)
    dr.text((x0, cy), focal, font=font, fill=(18, 59, 43), anchor="lm")
    # a tilt about the focal phrase, so the pages don't line up like a slideshow
    return im.rotate(float(rng.uniform(-2.0, 2.0)), resample=Image.BICUBIC, center=(W / 2, cy), fillcolor=bg)


def match_frames(n, d, start):
    rng = np.random.default_rng(d.get("seed", 3))
    count = int(np.ceil(n * 12 / FPS)) + 1
    order = [PAGES[k % len(PAGES)] for k in rng.permutation(count * 2)[:count]]
    pages = [match_page(s, d, rng) for s in order]
    out = []
    for k in range(n):
        p = int(k * 12 / FPS)
        if k == 0 or p != int((k - 1) * 12 / FPS):
            SFX.append((round(start + k / FPS, 3), f"page-{rng.integers(2, 10)}.wav", 0.22))
        z = 1.0 + 0.12 * k / max(1, n - 1)  # the slow push in
        im = pages[p].resize((round(W * z), round(H * z)), Image.LANCZOS)
        l, t = (im.width - W) // 2, (im.height - H) // 2
        out.append(im.crop((l, t, l + W, t + H)))
    return out


def build_shots():
    card = paper()
    parts = []
    for i, (a, b, kind, d) in enumerate(SHOTS):
        n, f = frames(a, b), os.path.join(TMP, f"shot{i:02d}.mp4")
        if kind == "cam":
            x, y, w, h = CROPS[d["crop"]][0]
            sp = d.get("speed", 1)
            vf = f"setpts={1 / sp}*PTS,fps={FPS},crop={w}:{h}:{x}:{y},scale={W}:{H}:flags=lanczos,{CAM_LOOK}"
            if sp != 1:  # the silent beat: one slowed piece
                ff("-ss", str(d["src"]), "-i", RAW, "-vf", vf, "-frames:v", str(n), *ENC, f)
            else:
                # a shot over a cut in the speech jumps with the sound (Ben, 2026-11-02: the lips ran up to 2 s behind
                # in the Thiem clip): one piece per spoken part, each from its own place in raw.mp4
                bits, t = [], 0.0
                for sa, sb in SEGS:
                    lo, hi = max(a, t), min(b, t + sb - sa)
                    if hi - lo > 1e-6:
                        bits.append((sa + lo - t, frames(lo, hi) if hi < b else n - sum(k for _, k in bits)))
                    t += sb - sa
                if not bits or t < b:  # past the speech (the hold): the picture runs on from the given src
                    bits = bits or [(d["src"], n)]
                    if sum(k for _, k in bits) < n:
                        bits[-1] = (bits[-1][0], n - sum(k for _, k in bits[:-1]))
                pieces = []
                for j, (src, k) in enumerate(bits):
                    pf = f"{f[:-4]}_{j}.mp4"
                    ff("-ss", f"{src:.3f}", "-i", RAW, "-vf", vf, "-frames:v", str(k), *ENC, pf)
                    pieces.append(pf)
                if len(pieces) == 1:
                    os.replace(pieces[0], f)
                else:
                    plst = f"{f[:-4]}.txt"
                    open(plst, "w").write("".join(f"file '{p}'\n" for p in pieces))
                    ff("-f", "concat", "-safe", "0", "-i", plst, "-c", "copy", f)
        elif kind == "broll":
            # crop: (x, y, w, h) in the source, e.g. to leave out a broadcaster's corner logo
            pre = "crop={2}:{3}:{0}:{1},".format(*d["crop"]) if d.get("crop") else ""
            vf = (f"{pre}setpts=1.15*PTS,fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
                  f"{FILM_LOOK}" + (f",eq=brightness={-d['dim']}:gamma=0.92" if d.get("dim") else ""))  # a little slower: calmer; dim: a bright clip toned down
            ff("-ss", str(d["at"]), "-i", os.path.join(WORK, "broll", d["file"] + ".mp4"), "-vf", vf, "-frames:v", str(n), *ENC, f)
        elif kind == "match":
            pages = os.path.join(TMP, f"match{i:02d}")
            os.makedirs(pages, exist_ok=True)
            for k, im in enumerate(match_frames(n, d, a)):
                im.save(os.path.join(pages, f"f_{k:04d}.png"))
            ff("-framerate", str(FPS), "-i", os.path.join(pages, "f_%04d.png"), "-frames:v", str(n), *ENC, f)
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
    if SFX:
        voice = add_sfx(voice)
    if not MUSIC:
        return voice
    mix = os.path.join(TMP, "mix.wav")
    ff("-i", voice, "-i", os.path.join(WORK, MUSIC), "-filter_complex",
       f"[1:a]atrim=0:{TOTAL - MUSIC_AT},asetpts=N/SR/TB,aresample=48000,loudnorm=I={MUSIC_LUFS}:TP=-6,afade=in:d=1.5,"
       f"adelay={round(MUSIC_AT * 1000)}:all=1,afade=out:st={TOTAL - 1.2}:d=1.2[m];"
       f"[0:a][m]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.89", "-ar", "48000", mix)
    return mix


def pcm(path):
    """a sound file as float32 stereo samples at 48 kHz"""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "2", "-ar", "48000", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()


def add_sfx(voice):
    """the SFX list laid over the voice: each sound's first 0.16 s (a flick of paper, not the whole page turn), faded out"""
    out = pcm(voice)
    for t, name, peak in SFX:
        s = pcm(os.path.join(SFX_DIR, name))
        s = s[np.argmax(np.abs(s).max(1) > 0.02):][:int(0.16 * 48000)]  # from where the sound starts
        s *= np.linspace(1, 0, len(s))[:, None] ** 2
        s *= peak / max(np.abs(s).max(), 1e-6)
        a = int(t * 48000)
        out[a:a + len(s)] += s[:max(0, len(out) - a)]
    path = os.path.join(TMP, "voice_sfx.wav")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ac", "2", "-ar", "48000", "-i", "-",
                    "-af", "alimiter=limit=0.89", path], input=np.clip(out, -1, 1).astype(np.float32).tobytes(), check=True)
    return path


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


def phrases(base=None):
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
    if CAPTIONS == "wrap":
        return wrap_phrases(chunks, base)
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


# ---- captions around the guest (CAPTIONS = "wrap") --------------------------------------------------------------
# Measured on DOAC's Dana White clip (Ben, 2026-11-02: "sie gehen so toll um den Gast rum"): small lower-case words in a
# column about the head, the first line at eye level, at most 3 lines with wide leading; on the face's height the words
# sit left and right of it (one or two a side, out at the column's edges), below the chin across the column. Every word
# pops in at its final place; the block clears at a sentence end, a pause or a cut. Here the face always stays free (in
# the original a middle word lands on a cheek now and then).
WRAP_SIZE, WRAP_LEAD, WRAP_COLOR = 76, 124, (238, 238, 236)
CARD_SIZE = 120


def face_in(t, base):
    """the biggest face in the built picture at t (output s) as (x0, y0, x1, y1) px, or None"""
    p = os.path.join(TMP, "face.jpg")
    ff("-ss", f"{t:.3f}", "-i", base, "-frames:v", "1", "-q:v", "2", p)
    if TOOLS not in sys.path:
        sys.path.insert(0, TOOLS)
    import faces
    fs = [f for f in faces.detect(p) if f["h"] > 0.12]  # a face in the crowd is no obstacle
    if not fs:
        return None
    f = max(fs, key=lambda f: f["w"] * f["h"])
    return f["x"] * W, f["y"] * H, (f["x"] + f["w"]) * W, (f["y"] + f["h"]) * H


def wrap_blocks(ws, face, font):
    """the chunk's words placed around the face: blocks of up to 3 lines, [(word, x, line centre y), ...] each"""
    gap = font.width(" ") * 1.6
    if face:
        x0, y0, x1, chin = face
        fw, fh, cx = x1 - x0, chin - y0, (x0 + x1) / 2
        pad = 0.08 * fw
        half = fw / 2 + pad + 0.31 * H  # room for a long word ("grandmother") on either side of the face
        L, R = max(56, cx - half), min(W - 56, cx + half)
        top, ob = y0 + 0.42 * fh, (x0 - pad, x1 + pad)
    else:  # B-roll without a face: one column in the middle
        L, R, top, ob, chin = W / 2 - 0.3 * H, W / 2 + 0.3 * H, 0.38 * H, None, 0

    def zones(y):
        if ob and y - 0.35 * WRAP_LEAD < chin:
            return [z for z in ((L, ob[0]), (ob[1], R)) if z[1] - z[0] > font.width("abc")]
        return [(L, R)]

    blocks, i = [], 0
    while i < len(ws):
        placed = []
        for k in range(3):
            if i >= len(ws):
                break
            y = top + k * WRAP_LEAD
            zs = zones(y) or [(L, R)]
            groups = []
            for zl, zr in zs:
                g = []
                while (i < len(ws) and len(g) < (2 if len(zs) == 2 else 4)
                       and sum(font.width(w["w"]) for w in g + [ws[i]]) + gap * len(g) <= zr - zl):
                    g.append(ws[i])
                    i += 1
                groups.append((zl, zr, g))
            if not any(g for _, _, g in groups):  # wider than any zone: on its own, from the column's left edge
                groups = [(L, R, [ws[i]])]
                i += 1
            for zl, zr, g in groups:
                if not g:
                    continue
                widths = [font.width(w["w"]) for w in g]
                if len(g) == 1:  # out at the column's edge: left of the face to the left, right of it to the right
                    xs = [zr - widths[0]] if ob and zl >= ob[1] - 1 else [zl]
                elif len(groups) == 2 or i < len(ws):  # spread over the zone
                    free = (zr - zl - sum(widths)) / (len(g) - 1)
                    xs = [zl + sum(widths[:j]) + free * j for j in range(len(g))]
                else:  # the chunk's last line: left-aligned, like the end of a paragraph
                    xs = [zl + sum(widths[:j]) + gap * j for j in range(len(g))]
                placed += [(w, x, y) for w, x in zip(g, xs)]
        blocks.append(placed)
    return blocks


def wrap_phrases(chunks, base):
    font, out = Type(WRAP_SIZE), []
    for sh, ws in chunks:
        if sh[2] == "match" or sh[2] == "card" and sh[3].get("text"):
            continue  # the match cut's phrase and a card's own lines say it
        face = face_in(min(ws[0]["t"] + 0.05, sh[1] - 0.05), base)
        for block in wrap_blocks(ws, face, font):
            ts = [w["t"] for w, _, _ in block]
            out.append({"shot": sh, "font": font, "color": WRAP_COLOR, "shadow": True, "t": min(ts),
                        "e": max(w["e"] for w, _, _ in block), "items": [(w["t"], w["w"], x, y) for w, x, y in block]})
    card = Type(CARD_SIZE)
    for sh in SHOTS:
        if sh[2] == "card" and sh[3].get("text"):
            lines = sh[3]["text"]
            y0 = H / 2 - (len(lines) - 1) * CARD_SIZE * 0.75
            items = [(o(t), line, W / 2 - card.width(line) / 2, y0 + k * CARD_SIZE * 1.5) for k, (t, line) in enumerate(lines)]
            out.append({"shot": sh, "font": card, "color": DARK_GREEN, "shadow": False, "t": sh[0], "e": sh[1], "items": items})
    out.sort(key=lambda p: p["t"])
    for i, p in enumerate(out):
        nxt = out[i + 1]["t"] if i + 1 < len(out) else TOTAL
        p["until"] = min(nxt, p["shot"][1], p["e"] + 0.8) if p["shadow"] else p["shot"][1]
    return out


def word_patch(text, font, color, shadow, cache={}):
    """one word (or card line) as an RGBA patch; its left edge and line centre sit at (pad, height / 2)"""
    key = (text, font.size, color, shadow)
    if key not in cache:
        m = font.mask(text)
        pad = 30
        img = Image.new("RGBA", (m.width + 2 * pad, m.height + 2 * pad), (0, 0, 0, 0))
        if shadow:
            for blur, alpha, dy in ((10, 170, 4), (2, 90, 1)):
                sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
                sh.paste((0, 0, 0, alpha), (pad, pad + dy), m)
                img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(blur)))
        fg = Image.new("RGBA", img.size, (0, 0, 0, 0))
        fg.paste(color + (255,), (pad, pad), m)
        cache[key] = (Image.alpha_composite(img, fg), pad)
    return cache[key]


def draw_wrap(frame, p, t):
    for at, text, x, y in p["items"]:
        if at <= t:
            img, pad = word_patch(text, p["font"], p["color"], p["shadow"])
            frame.alpha_composite(img, (int(x - pad), int(y - img.height / 2)))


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
    ph = phrases(base)
    if CAPTIONS == "wrap":
        dump = [{"at": p["t"], "until": p["until"], "text": " ".join(it[1] for it in p["items"])} for p in ph]
    else:
        dump = [{"at": p["words"][0]["t"], "until": p["until"], "text": " ".join(w["w"] for w in p["words"])} for p in ph]
    json.dump(dump, open(os.path.join(TMP, "captions.json"), "w"), ensure_ascii=False, indent=1)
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
        if CAPTIONS == "wrap":
            for p in ph:
                if p["t"] <= t < p["until"]:
                    draw_wrap(frame, p, t)
        else:
            p = next((p for p in ph if p["words"][0]["t"] <= t < p["until"]), None)
            if p:
                img, pos = layer(p, sum(1 for w in p["words"] if w["t"] <= t))
                frame.alpha_composite(img, pos)
        frame.alpha_composite(dark if shot_at(t)[2] in ("card", "match") else light, lpos)
        enc.stdin.write(frame.convert("RGB").tobytes())
    enc.stdin.close()
    enc.wait()
    dec.wait()


if __name__ == "__main__":
    print(f"{len(SHOTS)} shots, {TOTAL:.2f} s", file=sys.stderr)
    render(build_shots(), build_audio())
    print(OUT)
