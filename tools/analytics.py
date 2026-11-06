"""analytics.py media <post id> <handle> <out dir> — what a TikTok post looks and sounds like in its first seconds,
for the weekly analysis (lib/analytics.mjs; Ben, 2026-11-06: "Wieso performen manche Videos super gut und manche super
schlecht?"). Public, no login.

Downloads the posted video once (yt-dlp, the version TikTok actually serves), then writes into <out dir>:
    first.jpg   four frames side by side (0.1, 1, 2, 3.5 s): what a viewer sees before deciding to stay
    media.json  {w, h, duration, first8 (the words of the first 8 s), language}
and deletes the video. Photo posts (slideshows) have no video: {photo: true}.

analytics.py slides <slideshow out dir> <out dir> — the same first.jpg for a photo post: its first four slides.
"""
import json
import os
import subprocess
import sys

from PIL import Image
from yt_dlp import YoutubeDL

FRAMES = [0.1, 1.0, 2.0, 3.5]
TILE = (270, 480)


def probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                          "-show_entries", "format=duration", "-of", "json", path], capture_output=True, text=True, check=True).stdout
    j = json.loads(out)
    s = (j.get("streams") or [{}])[0]
    return int(s.get("width") or 0), int(s.get("height") or 0), float(j.get("format", {}).get("duration") or 0)


def tile(path):
    im = Image.open(path).convert("RGB")
    im.thumbnail(TILE)  # 4:3 posts keep their black bars: that is what the viewer saw
    t = Image.new("RGB", TILE)
    t.paste(im, ((TILE[0] - im.width) // 2, (TILE[1] - im.height) // 2))
    return t


def strip(tiles, out):
    s = Image.new("RGB", (TILE[0] * len(FRAMES) + 8 * (len(FRAMES) - 1), TILE[1]), "white")
    for i, t in enumerate(tiles):
        s.paste(t, (i * (TILE[0] + 8), 0))
    s.save(out, quality=82)


def sheet(video, out):
    tiles = []
    for i, t in enumerate(FRAMES):
        f = out + f".{i}.jpg"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(t), "-i", video, "-frames:v", "1", f], check=False)
        if os.path.exists(f):
            tiles.append(tile(f))
            os.remove(f)
    strip(tiles, out)


def first_words(video, wav):
    import mlx_whisper
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", video, "-t", "8", "-vn", "-ac", "1", "-ar", "16000", wav], check=True)
    try:
        r = mlx_whisper.transcribe(wav, path_or_hf_repo="mlx-community/whisper-large-v3-turbo", verbose=None)
        return r.get("text", "").strip(), r.get("language") or ""
    finally:
        os.remove(wav)


def media(pid, handle, out):
    os.makedirs(out, exist_ok=True)
    video = os.path.join(out, "post.mp4")
    url = f"https://www.tiktok.com/@{handle}/video/{pid}"
    # yt-dlp's own choice of format: "best[...]" picked a 576 px copy of a post TikTok also serves in 1080 (2026-11-06)
    with YoutubeDL({"quiet": True, "no_warnings": True, "noprogress": True, "outtmpl": video, "overwrites": True}) as y:
        try:
            info = y.extract_info(url, download=True)
        except Exception as e:  # a photo post has no video to download
            if "photo" in str(e).lower() or "image" in str(e).lower() or "no video formats" in str(e).lower():
                return {"photo": True}
            raise
    if not os.path.exists(video):
        return {"photo": True}
    try:
        w, h, d = probe(video)
        if not w:  # a photo post comes down as its sound only
            return {"photo": True}
        # the upload's quality: the biggest copy TikTok serves of it
        sizes = [(f.get("width") or 0, f.get("height") or 0) for f in info.get("formats") or [] if f.get("vcodec") not in (None, "none")]
        uw, uh = max(sizes, key=lambda x: x[0] * x[1], default=(w, h))
        sheet(video, os.path.join(out, "first.jpg"))
        text, lang = first_words(video, os.path.join(out, "first.wav"))
        return {"w": uw or w, "h": uh or h, "duration": round(d, 1), "first8": text, "language": lang}
    finally:
        os.remove(video)


if __name__ == "__main__":
    if sys.argv[1] == "media":
        r = media(sys.argv[2], sys.argv[3], sys.argv[4])
        json.dump(r, open(os.path.join(sys.argv[4], "media.json"), "w"), ensure_ascii=False)
        print(json.dumps(r, ensure_ascii=False))
    elif sys.argv[1] == "slides":
        src, out = sys.argv[2], sys.argv[3]
        os.makedirs(out, exist_ok=True)
        pics = sorted(f for f in os.listdir(src) if f.lower().endswith((".jpg", ".png")))[:len(FRAMES)]
        strip([tile(os.path.join(src, f)) for f in pics], os.path.join(out, "first.jpg"))
        print(json.dumps({"photo": True, "slides": len(pics)}))
