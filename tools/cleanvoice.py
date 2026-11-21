"""cleanvoice.py <in.wav> <out.wav> — bad testimonial sound cleaned (Ben, 2026-11-21).

Testimonials are filmed on the camera's microphone from a distance (Michael Sack: -51.7 LUFS, room echo, a machine in
the background). Ben listened to four versions and picked "KI stark": DeepFilterNet 3 at full strength (no attenuation
limit). Runs in .venv-audio (scripts/setup-audio.sh) on the CPU, 4 threads, always through tools/guard.py.

The video is cleaned in 60 s pieces with 1 s overlaps (crossfaded), so a long video never needs more memory than a short
one (about 0.7 GB). in.wav: any rate/channels; out.wav: 48 kHz mono.
"""
import sys
import types

# DeepFilterNet 0.5.6 imports torchaudio.backend.common, which newer torchaudio dropped; only a type name is used from it
_m = types.ModuleType("torchaudio.backend.common")
_m.AudioMetaData = object
sys.modules["torchaudio.backend"] = types.ModuleType("torchaudio.backend")
sys.modules["torchaudio.backend.common"] = _m

import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402
import torch  # noqa: E402

torch.set_num_threads(4)
from df.enhance import enhance, init_df  # noqa: E402

PIECE, OVERLAP = 60, 1.0


def main(src, dst):
    model, state, _ = init_df(log_level="ERROR")
    sr = state.sr()
    a, r = sf.read(src, dtype="float32", always_2d=True)
    a = a.mean(axis=1)
    if r != sr:
        import librosa
        a = librosa.resample(a, orig_sr=r, target_sr=sr)
    n, step, ov = len(a), PIECE * sr, int(OVERLAP * sr)
    out = np.zeros(n, np.float32)
    fade = np.linspace(0, 1, ov, dtype=np.float32)
    pos = 0
    while pos < n:
        s0 = max(0, pos - ov)
        piece = a[s0:min(n, pos + step)]
        with torch.no_grad():
            y = enhance(model, state, torch.from_numpy(piece.copy())[None]).squeeze(0).numpy()[:len(piece)]
        if s0 < pos:  # crossfade the overlap with the piece before
            k = pos - s0
            out[s0:pos] = out[s0:pos] * (1 - fade[:k]) + y[:k] * fade[:k]
            y = y[k:]
        out[pos:pos + len(y)] = y
        pos += step
    sf.write(dst, out, sr)
    print(f"cleanvoice: {n / sr:.1f} s")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
