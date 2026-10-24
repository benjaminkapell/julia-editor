"""Every sound effect at its level against the voice, and a check that it is heard (Ben 2026-10-25, with earshot:
"is every sound audible under my voice, but not too loud?").

  .venv/bin/python tools/sfxlevel.py VOICE < {"cues": [{t, s}, ...]}  ->  {"cues": [{t, s, g, over, heard}], ...}

The level (earshot's bed model, lib: earshot.forge.kit, turned around for a voice-led clip): a sound's loudness is
its loudest 50 ms, K-weighted (sounds.json `loud`). Each role plays at its own level (the median of its sounds at
their catalogue gain, so the clips keep the balance Ben approved), moved with the voice around the cue: up to 4 dB
louder where the voice is loud, quieter in a pause. A quiet variant no longer gets lost and a loud one no longer jumps.

The check is measured on the two stems, not on the mix: earshot's event detector finds an onset near any cue in a
clip full of speech (5 events/s, tested on the Hanning clip: 71 % within 40 ms, with words among the hits, at 39 %
chance), so it cannot tell whether a sound is heard. Here the sound is compared with the voice at the same moment in
three bands (under 200 Hz, 200 Hz-2 kHz, over 2 kHz): where it beats the voice in one band it is heard (a click
over the speech's top end, a boom under it). A sound that is heard nowhere is lifted up to 6 dB; one louder than the
voice itself is turned down.
"""
import json
import os
import sys
from collections import defaultdict
from statistics import median

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault('EARSHOT_HOME', os.path.join(ROOT, '.earshot'))
os.environ.setdefault('EARSHOT_OFFLINE', '1')
import numpy as np                                   # noqa: E402
from scipy import signal                             # noqa: E402
from earshot import audio                            # noqa: E402
from earshot.forge.kit import _kpower                # noqa: E402

SR = 48000
W = 2400                                             # 50 ms frames
SPEECH = -45.0                                       # a 50 ms frame of speech (LUFS scale), not a pause
BANDS = [('low', signal.butter(4, 200, 'lowpass', fs=SR, output='sos')),
         ('mid', signal.butter(4, [200, 2000], 'bandpass', fs=SR, output='sos')),
         ('high', signal.butter(4, 2000, 'highpass', fs=SR, output='sos'))]
HEARD_DB = 0.0                                       # the sound beats the voice in one band in one 50 ms frame
COVER_DB = -1.0                                      # its loudest 50 ms over the voice's level there: it covers the words


def db(p):
    return 10 * np.log10(np.asarray(p) + 1e-24)


def frames(p):
    k = len(p) // W
    return p[:k * W].reshape(k, W).mean(1)


def main():
    voice_path, req = sys.argv[1], json.load(sys.stdin)
    cat = json.load(open(os.path.join(ROOT, 'assets', 'sfx', 'sounds.json')))
    # each role's level: its sounds' loudest 50 ms at their catalogue gain, the median
    per = defaultdict(list)
    for S in cat.values():
        if S.get('loud') is not None:
            per[S['role']].append(S['loud'] + 20 * np.log10(S['gain']))
    role_level = {r: median(v) for r, v in per.items()}

    v = audio.load(voice_path)                       # (n, 2) at 48 kHz
    lv = db(frames(_kpower(v))) - 0.691              # the voice's 50 ms levels, LUFS scale
    speech = lv[lv > SPEECH]
    clip = float(np.percentile(speech, 75)) if len(speech) else -20.0
    vm = v.mean(1)
    vb = {name: db(frames(signal.sosfilt(sos, vm) ** 2)) for name, sos in BANDS}

    out = []
    for c in req['cues']:
        S = cat.get(c['s'])
        if not S or S.get('loud') is None:
            out.append(dict(c))
            continue
        a, b = int((c['t'] - 1.0) * SR / W), int((c['t'] + 1.0) * SR / W)
        near = lv[max(0, a):max(0, b)]
        near = near[near > SPEECH]
        d = float(np.clip(np.percentile(near, 75) - clip, -4, 4)) if len(near) >= 4 else -3.0
        base = 20 * np.log10(S['gain'])
        g_db = float(np.clip(role_level[S['role']] - S['loud'] + d, base - 8, base + 8))

        # the sound where it plays, frame-aligned with the voice
        y = audio.load(os.path.join(ROOT, 'assets', 'sfx', S['file']))
        start = c['t'] - S['peak']
        f0 = int(np.floor(start * SR / W))
        y = np.concatenate([np.zeros((int(round(start * SR)) - f0 * W, 2)), y])   # starts on a voice frame
        ym = y.mean(1)
        ky = db(frames(_kpower(y))) - 0.691
        live = ky > ky.max() - 20                    # the frames where the sound is
        sb = {name: db(frames(signal.sosfilt(sos, ym) ** 2)) for name, sos in BANDS}
        idx = np.arange(f0, f0 + len(ky))
        ok = (idx >= 0) & (idx < len(lv)) & live
        if not ok.any():
            out.append(dict(c, g=round(10 ** (g_db / 20), 3)))
            continue

        def margins(g):
            best = max(float(np.max(sb[n][:len(ky)][ok] + g - vb[n][idx[ok]])) for n, _ in BANDS)
            cover = float(np.max(ky[ok] + g) - max(float(np.percentile(near, 75)) if len(near) >= 4 else clip - 3, SPEECH))
            return best, cover

        best, cover = margins(g_db)
        lift = 0.0
        while best < HEARD_DB and lift < 6 and cover + 1 < COVER_DB:
            lift += 1
            best, cover = margins(g_db + lift)
        g_db += lift
        if cover > COVER_DB:                         # never louder than the words
            g_db -= cover - COVER_DB
            best, cover = margins(g_db)
        out.append(dict(c, g=round(10 ** (g_db / 20), 3), over=round(best, 1), heard=bool(best >= HEARD_DB)))
    json.dump({'cues': out, 'voice_lufs': round(clip, 1)}, sys.stdout)


if __name__ == '__main__':
    main()
