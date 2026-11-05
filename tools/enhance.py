"""enhance.py <raw.mp4> <edit.json> <out.wav> — the guest's voice made clearer (Ben, 2026-11-05: Victoria Kurz spoke into
her AirPods Max's microphone and sounded "leicht robotisch"; a voice enhancer switch, only on the guest's voice).

Runs in .venv-enhance (Resemble Enhance, local, on the Mac's GPU; deepspeed is a stub there: it is only imported for
training). The whole section the clip is cut from (edit.json f0..f1) is enhanced once and kept next to the clip
(enhanced-<f0>-<f1>.wav, so cutting again doesn't redo it); out.wav is raw.mp4's sound with the guest's shots
(src_shots "who": "guest") taken from it, levelled to the original and joined with 40 ms crossfades. Mark's studio
microphone stays as it is. reframe.py render takes out.wav as the clip's sound (--audio).
"""
import json
import os
import subprocess
import sys

import numpy as np
import soundfile as sf

SR = 44100
FADE = int(0.04 * SR)


def read(path, start=None, dur=None):
    args = ["ffmpeg", "-v", "error"] + (["-ss", f"{start:.4f}", "-t", f"{dur:.4f}"] if start is not None else []) + \
           ["-i", path, "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    return np.frombuffer(subprocess.run(args, capture_output=True, check=True).stdout, np.float32).copy()


def enhanced_section(raw, s, e, cache):
    if os.path.exists(cache):
        a, _ = sf.read(cache, dtype="float32")
        return a
    import torch
    from resemble_enhance.enhancer.inference import enhance
    wav = torch.from_numpy(read(raw, s, e - s))
    dev = "mps" if torch.backends.mps.is_available() else "cpu"
    try:
        y, sr = enhance(wav, SR, dev, nfe=32, solver="midpoint", lambd=0.9, tau=0.5)
    except Exception as err:  # the GPU path failed: the CPU is slower but works
        print("enhance: GPU failed, CPU:", str(err)[:200], file=sys.stderr)
        y, sr = enhance(wav, SR, "cpu", nfe=32, solver="midpoint", lambd=0.9, tau=0.5)
    y = y.cpu().numpy().astype(np.float32)
    if sr != SR:
        import librosa
        y = librosa.resample(y, orig_sr=sr, target_sr=SR)
    sf.write(cache, y, SR)
    return y


def main(raw, edit_path, out):
    p = json.load(open(edit_path))
    fps, f0, f1 = p["source"]["fps"], p["f0"], p["f1"]
    s, e = f0 / fps, f1 / fps
    orig = read(raw)
    cache = os.path.join(os.path.dirname(os.path.abspath(out)), f"enhanced-{f0}-{f1}.wav")
    enh = enhanced_section(raw, s, e, cache)
    i0 = round(s * SR)
    n = min(len(enh), len(orig) - i0)
    # the guest's stretches of the section (src_shots are frames from f0), as samples of raw.mp4
    spans = [(i0 + round(sh["s"] / fps * SR), i0 + round(sh["e"] / fps * SR)) for sh in p.get("src_shots", []) if sh.get("who") == "guest"]
    spans = [(max(i0, a), min(i0 + n, b)) for a, b in spans if b > a]
    w = np.zeros(len(orig), np.float32)  # how much of the enhanced voice is heard: 0 = original, 1 = enhanced
    for a, b in spans:
        w[a:b] = 1
    if not spans:
        print("enhance: no guest shots found, the sound stays as it is", file=sys.stderr)
    # soft joins: a short ramp at each edge
    k = np.ones(FADE, np.float32) / FADE
    w = np.convolve(w, k, mode="same").astype(np.float32)
    full = orig.copy()
    full[i0:i0 + n] = enh[:n]
    # the enhanced voice at the original's level (RMS over the guest's stretches)
    g = w > 0.5
    if g.any():
        ro, re_ = np.sqrt(np.mean(orig[g] ** 2)), np.sqrt(np.mean(full[g] ** 2))
        if re_ > 1e-6:
            full[i0:i0 + n] *= ro / re_
    mix = orig * (1 - w) + full * w
    sf.write(out, np.clip(mix, -1, 1), SR)
    print(json.dumps({"guest_seconds": round(float(g.sum()) / SR, 1), "spans": len(spans)}))


if __name__ == "__main__":
    main(*sys.argv[1:4])
