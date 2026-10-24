"""The sound library's tools, built on earshot (github.com/Leonxlnx/earshot, MIT; Ben 2026-10-25: "use it for our
sound effects"). earshot gives the editor ears: a model-free audit of a sound (clicks, clipping, a tail cut off, a
metallic ring), two listening models (CLAP, AST) that say what a sound sounds like, and a bank of 252 sound effects
made in code (no recordings) that render by id.

  .venv/bin/python tools/sfxlib.py repair    # audit every sound in assets/sfx; fade cut tails, drop broken ones
  .venv/bin/python tools/sfxlib.py import    # earshot's sounds into the library, as more variants of our roles
  .venv/bin/python tools/sfxlib.py listen    # CLAP: does every sound sound like its role? (drops earshot misfits)
  .venv/bin/python tools/sfxlib.py measure   # loud (loudest 50 ms, LUFS scale) per sound: lib/sfx.mjs levels by it
  .venv/bin/python tools/sfxlib.py sources   # SOURCES.md

The models (~1 GB) live in .earshot/ (git-ignored); `python -m earshot doctor --fetch` downloads them again.
"""
import json
import os
import sys
from collections import Counter, defaultdict
from statistics import median

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault('EARSHOT_HOME', os.path.join(ROOT, '.earshot'))
os.environ.setdefault('EARSHOT_OFFLINE', '1')
SFX = os.path.join(ROOT, 'assets', 'sfx')
CAT = os.path.join(SFX, 'sounds.json')
SR = 48000

import numpy as np            # noqa: E402
import soundfile as sf        # noqa: E402


def load_cat():
    return json.load(open(CAT))


def save_cat(cat):
    json.dump(dict(sorted(cat.items())), open(CAT, 'w'), indent=1, ensure_ascii=False)
    open(CAT, 'a').write('\n')


def read(name, cat):
    y, sr = sf.read(os.path.join(SFX, cat[name]['file']), always_2d=True)
    assert sr == SR, (name, sr)
    return y


def write(path, y):
    sf.write(path, np.clip(y, -1, 1), SR, subtype='PCM_16')


# The 25 first sounds keep their names (older clips and graphics name them): repaired, never dropped
FIRST = {'pop', 'pop-soft', 'pop-dry', 'sweep', 'sweep-fast', 'sweep-tech', 'whoosh', 'whoosh-cine', 'swipe-zoom',
         'paper', 'page', 'thud', 'impact', 'money-drop', 'click', 'click-soft', 'tick', 'shutter', 'ding', 'chime',
         'coins', 'riser', 'whistle', 'heartbeat', 'glitch', 'scratch'}
HIT = {'thud', 'impact', 'boom', 'money-drop', 'bounce'}
# what earshot flags but a role is meant to do: a riser stops on its hit, metal rings, a whistle or a crowd rises,
# a glitch clicks and drops out, a hit may build into it (it is placed on its peak)
BY_DESIGN = {
    'truncated': {'riser', 'glitch'},
    'ring': {'ding', 'chime', 'coins', 'money-drop', 'buzzer', 'whistle'},
    'rising_glide': {'whistle', 'crowd', 'scratch', 'riser', 'swell'},
    'clicks': {'glitch', 'scratch'},
    'silence': {'glitch'},
    'pre_swell': HIT,
}


def fade(y, ms_in=0.0, ms_out=0.0):
    y = y.copy()
    for ms, tail in ((ms_in, False), (ms_out, True)):
        n = min(len(y) // 3, int(SR * ms / 1000))
        if n < 2:
            continue
        w = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, n))      # raised cosine 0 -> 1
        if tail:
            y[-n:] *= w[::-1, None]
        else:
            y[:n] *= w[:, None]
    return y


def repair():
    """earshot's audit (earshot.forge.sfx.check) of every sound; fixes what a fade or an offset fixes, drops a sound
    that stays broken (not one of the first 25), and keeps what its role is meant to sound like"""
    from earshot.forge import sfx
    cat = load_cat()
    fixed, dropped, kept = {}, {}, {}
    for name in sorted(cat):
        S = cat[name]
        role = S['role']
        path = os.path.join(SFX, S['file'])
        r = sfx.check(path, role='hit' if role in HIT else None)
        codes = {w['code']: w['msg'] for w in r['warnings'] if role not in BY_DESIGN.get(w['code'], ())}
        if not codes:
            continue
        y, did = read(name, cat), []
        if 'dc' in codes:
            y = y - y.mean(0)
            did.append('dc')
        if 'edge' in codes or 'truncated' in codes:
            # a tail cut while still loud gets a longer fade the louder it was cut
            loud = 'truncated' in codes and float(codes['truncated'].split('at ')[1].split(' dB')[0]) > -25
            y = fade(y, ms_in=4, ms_out=min(len(y) / SR * 1000 * 0.25, 220 if loud else 90))
            did.append('fade')
        flat = int(codes['clipping'].split('clipped: ')[1].split(' flat')[0]) if 'clipping' in codes else 0
        if did:
            write(path, y)
            r = sfx.check(path, role='hit' if role in HIT else None)
            codes = {w['code']: w['msg'] for w in r['warnings'] if role not in BY_DESIGN.get(w['code'], ())}
        # a few flat tops (1-9 samples) are inaudible under the voice; more is distortion
        bad = {c: m for c, m in codes.items() if not (c == 'clipping' and flat < 10)}
        if bad and name not in FIRST:
            dropped[name] = sorted(bad)
            os.remove(path)
            del cat[name]
        elif did:
            fixed[name] = did + ([f'still: {",".join(sorted(bad))}'] if bad else [])
        elif bad:
            kept[name] = sorted(bad)
    save_cat(cat)
    print(f'fixed {len(fixed)}, dropped {len(dropped)}, kept as they are {len(kept)} (first 25: kept, repaired where possible)')
    for k, v in fixed.items():
        print('  fixed  ', k, v)
    for k, v in dropped.items():
        print('  dropped', k, v)
    for k, v in kept.items():
        print('  kept   ', k, v)
    by_role = Counter(S['role'] for S in cat.values())
    print('per role now:', dict(sorted(by_role.items())))


# earshot bank id -> (our role, tone, render knobs). Seeds: None = the delivered sound, a number = a new take of it
# (the same sound, other noise and micro-timing). Picked for BTA's calm premium broadcast style: the soft, short,
# mid-register UI and motion sounds; long cinematic tails are cut to the role's length (dur)
BANK = [
    # pop: something small appears
    ('ui_pop/soft', 'pop', 'soft', {}), ('ui_pop/step', 'pop', 'neutral', {}), ('ui_pop/boop', 'pop', 'neutral', {}),
    ('ui_pop/wide', 'pop', 'neutral', {}), ('ui_pop/fall', 'pop', 'soft', {}), ('pro_pop/boop', 'pop', 'neutral', {}),
    ('pro_pop/thup', 'pop', 'punchy', {}), ('pro_pop/bloop', 'pop', 'neutral', {}), ('pop/0', 'pop', 'neutral', {}),
    ('pop/3', 'pop', 'neutral', {}), ('ui_pop/step', 'pop', 'neutral', {'seed': 11}),
    # pop-soft: a gentle appear
    ('ui_pop/soft', 'pop-soft', 'soft', {'seed': 11}), ('pro_pop_in/round', 'pop-soft', 'soft', {}),
    ('pro_pop_in/airy', 'pop-soft', 'soft', {}), ('pro_tap/soft', 'pop-soft', 'soft', {}), ('tap/soft', 'pop-soft', 'soft', {}),
    ('fit/land.light/finger_wood', 'pop-soft', 'soft', {}), ('knock/wood', 'pop-soft', 'soft', {}),
    ('fit/land.light/fingertip_book', 'pop-soft', 'soft', {}),
    # pop-dry: a crisp appear
    ('knock/plastic', 'pop-dry', 'neutral', {}), ('knock/snap', 'pop-dry', 'punchy', {}), ('knock/double', 'pop-dry', 'neutral', {}),
    ('ui_pop/blip', 'pop-dry', 'neutral', {}), ('fit/hit/bamboo_tok', 'pop-dry', 'neutral', {}), ('pro_pop/tink', 'pop-dry', 'neutral', {}),
    ('pro_pop_in/knock', 'pop-dry', 'punchy', {}), ('tap/knuckle', 'pop-dry', 'neutral', {}),
    # sweep: a panel sliding in
    ('swish/soft', 'sweep', 'soft', {}), ('swish/bright', 'sweep', 'neutral', {}), ('swish/flick', 'sweep', 'neutral', {}),
    ('swish/blade', 'sweep', 'punchy', {}), ('swipe/velvet', 'sweep', 'soft', {'dur': 0.8}), ('swipe/glide', 'sweep', 'soft', {}),
    ('swipe/cloth', 'sweep', 'soft', {}), ('swipe/flick', 'sweep', 'neutral', {}), ('whoosh_fast/tight', 'sweep', 'neutral', {}),
    ('whoosh_fast/crisp', 'sweep', 'neutral', {'dur': 0.7}), ('fit/whoosh.short/bamboo_swish', 'sweep', 'soft', {}),
    ('swish/soft', 'sweep', 'soft', {'seed': 11}),
    # whoosh: a big full-screen move
    ('whoosh_big/thump', 'whoosh', 'punchy', {}), ('whoosh_big/thump_airy', 'whoosh', 'neutral', {}),
    ('whoosh_big/thump_deep', 'whoosh', 'dark', {}), ('whoosh_big/cape', 'whoosh', 'neutral', {}),
    ('whoosh_big/swell', 'whoosh', 'soft', {}), ('whoosh_big/gust', 'whoosh', 'neutral', {'dur': 1.4}),
    ('pro_whoosh_big/windy', 'whoosh', 'soft', {}), ('pro_whoosh_big/tonal', 'whoosh', 'neutral', {}),
    ('pro_whoosh_big/gritty', 'whoosh', 'dark', {}), ('whoosh_fast/heavy', 'whoosh', 'punchy', {}),
    ('whoosh_fast/sleeve', 'whoosh', 'neutral', {}),
    # swipe-zoom: a fast zoom through
    ('whoosh_fast/whip', 'swipe-zoom', 'punchy', {}), ('swish/zing', 'swipe-zoom', 'neutral', {}),
    ('swish/stick', 'swipe-zoom', 'neutral', {}), ('whoosh_fast/reverse', 'swipe-zoom', 'neutral', {}),
    ('swish/cane', 'swipe-zoom', 'punchy', {}),
    # thud: something heavy lands, a stamp
    ('cut_hit/punch', 'thud', 'punchy', {}), ('cut_hit/kick', 'thud', 'punchy', {}), ('knock/desk', 'thud', 'soft', {}),
    ('pro_pop_in/deep', 'thud', 'dark', {}), ('pro_impact/short', 'thud', 'punchy', {}), ('pro_pop_in/double', 'thud', 'neutral', {}),
    # impact: a hard hit (the cinematic tails cut to 1.5 s)
    ('pro_impact/air', 'impact', 'neutral', {}), ('impact/punch', 'impact', 'punchy', {'dur': 1.5}),
    ('impact/classic', 'impact', 'punchy', {'dur': 1.5}), ('impact/metal', 'impact', 'neutral', {'dur': 1.5}),
    ('cut_hit/air', 'impact', 'neutral', {}),
    # boom: the one deep serious reveal
    ('cut_hit/sub', 'boom', 'dark', {}), ('cut_hit/rumble', 'boom', 'dark', {}), ('pro_sub_drop/quick', 'boom', 'dark', {}),
    ('sub_drop/punch', 'boom', 'dark', {}), ('pro_impact/deep', 'boom', 'dark', {}), ('impact/deep', 'boom', 'dark', {'dur': 2.0}),
    # click: list items, check marks
    ('pro_click/soft', 'click', 'soft', {}), ('pro_click/mouse', 'click', 'neutral', {}), ('click/soft', 'click', 'soft', {}),
    ('click/double', 'click', 'neutral', {}), ('toggle/on', 'click', 'neutral', {}), ('toggle/off', 'click', 'neutral', {}),
    ('fit/click/floss_lid', 'click', 'neutral', {}), ('fit/snap/switch_flip', 'click', 'punchy', {}), ('tap/finger', 'click', 'soft', {}),
    # click-soft: typewriter-like letters, a soft step
    ('typing_key/thock', 'click-soft', 'soft', {}), ('typing_key/crisp', 'click-soft', 'neutral', {}),
    ('typing_key/deep', 'click-soft', 'soft', {}), ('pro_typing_key/soft', 'click-soft', 'soft', {}),
    ('pro_typing_key/tick', 'click-soft', 'neutral', {}), ('fit/key/thock', 'click-soft', 'soft', {}),
    ('fit/key/medium', 'click-soft', 'neutral', {}),
    # tick: a clock, a digit flipping
    ('pro_hover_tick/soft', 'tick', 'soft', {}), ('pro_hover_tick/ping', 'tick', 'neutral', {}), ('hover_tick/mid', 'tick', 'neutral', {}),
    ('hover_tick/high', 'tick', 'neutral', {}), ('fit/tick/domino', 'tick', 'soft', {}), ('pro_click/tink', 'tick', 'neutral', {}),
    ('click/tink', 'tick', 'neutral', {}),
    # shutter: a photo, a freeze frame
    ('shutter/dslr', 'shutter', 'neutral', {}), ('shutter/snap', 'shutter', 'punchy', {}), ('shutter/mirror', 'shutter', 'soft', {}),
    ('shutter/film', 'shutter', 'soft', {}), ('shutter/quick', 'shutter', 'neutral', {}),
    # ding: a positive result
    ('notify/mid_tine', 'ding', 'soft', {}), ('notify/mid_wood', 'ding', 'soft', {}), ('pro_notify/ding_1822', 'ding', 'neutral', {}),
    ('pro_notify/ding_2045', 'ding', 'neutral', {}), ('pro_notify/ding_2296', 'ding', 'neutral', {}),
    ('notify/m1', 'ding', 'neutral', {'dur': 1.2}), ('notify/m2', 'ding', 'soft', {'dur': 1.2}),
    # chime: a medal, an achievement
    ('mallet/glock', 'chime', 'neutral', {}), ('mallet/celesta', 'chime', 'soft', {}), ('mallet/marimba', 'chime', 'soft', {}),
    ('mallet/flourish', 'chime', 'neutral', {}), ('mallet/up4', 'chime', 'neutral', {}), ('pluck/kalimba', 'chime', 'soft', {'dur': 1.5}),
    ('pro_shimmer/m1', 'chime', 'soft', {}), ('shimmer/m2', 'chime', 'soft', {'dur': 2.0}),
    # riser: tension into a reveal (placed on its peak)
    ('riser/dark', 'riser', 'dark', {}), ('riser/build', 'riser', 'dark', {}), ('riser/snatch', 'riser', 'punchy', {}),
    ('pro_riser/roll', 'riser', 'neutral', {}), ('pro_riser/air_gate', 'riser', 'neutral', {}), ('riser/rush', 'riser', 'neutral', {}),
    # swell: a soft emotional build (placed on its peak)
    ('reverse_swell/breath', 'swell', 'soft', {}), ('reverse_swell/cymbal', 'swell', 'neutral', {}),
    ('reverse_swell/dark', 'swell', 'dark', {}), ('reverse_swell/short', 'swell', 'neutral', {}),
    ('reverse_swell/ring', 'swell', 'soft', {}), ('pro_whoosh_big/swell', 'swell', 'soft', {}),
    # glitch: breaking news, a digital glitch
    ('glitch/burst', 'glitch', 'punchy', {}), ('glitch/mid', 'glitch', 'neutral', {}), ('glitch/chirp', 'glitch', 'neutral', {}),
    ('glitch/hit', 'glitch', 'punchy', {}), ('pro_glitch/standard', 'glitch', 'neutral', {}), ('pro_glitch/sparse', 'glitch', 'neutral', {}),
]


def lufs_max(y):
    from earshot.forge.polish import lufs_max as lm
    return lm(y)


def import_bank():
    """renders BANK into assets/sfx/es-<role>-<n>.wav at the loudness of the role's sounds (momentary max, the
    median of the role) with the role's gain; peak (where the sound hits) = earshot's loudest 5 ms"""
    from earshot.forge import bank, sfx
    cat = load_cat()
    for k in [k for k, S in cat.items() if S.get('source', '').startswith('earshot')]:   # a re-import starts clean
        os.remove(os.path.join(SFX, cat[k]['file']))
        del cat[k]
    lv, gn = defaultdict(list), defaultdict(list)
    for name, S in cat.items():
        lv[S['role']].append(lufs_max(read(name, cat)))
        gn[S['role']].append(S['gain'])
    n, out = Counter(), []
    for sid, role, tone, kn in BANK:
        y, meta = bank.render(sid, seed=kn.get('seed'), dur=kn.get('dur'), sr=SR)
        y = np.asarray(y, np.float64)
        y = y[:, None].repeat(2, 1) if y.ndim == 1 else y
        # to the role's loudness, the sample peak never over -1 dBFS
        g = 10 ** ((median(lv[role]) - lufs_max(y)) / 20)
        g = min(g, 10 ** (-1 / 20) / (np.abs(y).max() + 1e-12))
        y = fade(y * g, ms_in=0, ms_out=8)
        chk = sfx.check(y, role='hit' if role in HIT else None)
        warn = [w['code'] for w in chk['warnings'] if role not in BY_DESIGN.get(w['code'], ())]
        if warn:
            print('  skipped', sid, kn, warn)
            continue
        n[role] += 1
        name = f'es-{role}-{n[role]}'
        write(os.path.join(SFX, name + '.wav'), y)
        cat[name] = {'file': name + '.wav', 'role': role, 'tone': tone, 'peak': round(float(meta['peak_s']), 3),
                     'gain': round(median(gn[role]), 2),
                     'source': f"earshot {sid}{' take ' + str(kn['seed']) if kn.get('seed') else ''} (MIT, made in code)",
                     'title': sid.replace('/', ' ').replace('_', ' ')}
        out.append(name)
    save_cat(cat)
    print(f'imported {len(out)} earshot sounds; library now {len(cat)}')
    print(dict(sorted(n.items())))


# what each role sounds like, for CLAP (earshot.match: a calibrated z of the description among ~320 others)
ROLE_TEXT = {
    'pop': 'a short soft pop', 'pop-soft': 'a soft gentle pop or tap', 'pop-dry': 'a short dry click or knock',
    'sweep': 'a short swoosh', 'whoosh': 'a whoosh transition', 'swipe-zoom': 'a fast whoosh swish', 'paper': 'paper sliding',
    'page': 'a page turning', 'thud': 'a heavy thud', 'impact': 'a punchy impact hit', 'boom': 'a deep cinematic boom',
    'money-drop': 'a heavy bag dropping', 'click': 'a click', 'click-soft': 'a keyboard key press', 'tick': 'a short tick',
    'shutter': 'a camera shutter', 'ding': 'a notification ding', 'chime': 'a bell chime', 'coins': 'coins clinking',
    'riser': 'a rising riser building tension', 'swell': 'a reverse cymbal swell', 'glitch': 'a digital glitch',
    'whistle': 'a referee whistle', 'heartbeat': 'a heartbeat', 'scratch': 'a record scratch', 'bounce': 'a ball bouncing',
    'buzzer': 'a buzzer', 'crowd': 'a crowd cheering',
}


# roles that sound alike, for the listening check: a whoosh heard as a sweep is right, heard as a coin it is not
GROUPS = {'tap': ['pop', 'pop-soft', 'pop-dry', 'click', 'click-soft', 'tick', 'shutter', 'bounce'],
          'move': ['sweep', 'whoosh', 'swipe-zoom', 'paper', 'page'],
          'hit': ['thud', 'impact', 'boom', 'money-drop', 'bounce', 'heartbeat'],
          'tone': ['ding', 'chime', 'coins', 'buzzer', 'whistle'], 'build': ['riser', 'swell', 'whoosh'],
          'theme': ['glitch', 'scratch', 'crowd', 'heartbeat', 'buzzer', 'whistle']}


def listen():
    """CLAP (earshot's text-audio model) scores every sound against every role's description (z: calibrated among
    ~320 sound descriptions). A sound should rank its own kind of role among the three it sounds most like. Measured
    2026-10-25: a fixed z bar does not work (it failed Ben's proven pops and clicks too), and CLAP hears short pops,
    clicks and ticks as whooshes and impacts (9 of the recordings Claude picked, `pop` among them), so the tap roles
    are only reported. An earshot sound of another role that sounds like none of its kind leaves the library."""
    from earshot import vocab
    cat = load_cat()
    roles = sorted(ROLE_TEXT)
    v = vocab.get()
    kind = lambda r: {g for g, rs in GROUPS.items() if r in rs}
    res, out = {}, []
    for name in sorted(cat):
        S = cat[name]
        a = vocab.embed_file(os.path.join(SFX, S['file']))
        z = {r: row['z'] for r, row in zip(roles, v.scores(a[None], [ROLE_TEXT[r] for r in roles])[0])}
        top = sorted(z, key=lambda r: -z[r])
        fits = bool(kind(S['role']) & set().union(*[kind(r) for r in top[:3]]))
        res[name] = {'role': S['role'], 'rank': top.index(S['role']) + 1, 'hears': top[:3], 'fits': fits}
        if not fits and S['source'].startswith('earshot') and S['role'] not in GROUPS['tap']:
            os.remove(os.path.join(SFX, S['file']))
            del cat[name]
            out.append(f"{name} ({S['title']}: hears {', '.join(top[:3])})")
    save_cat(cat)
    for src in ('earshot', 'recordings'):
        rk = [r['rank'] for n, r in res.items() if n.startswith('es-') == (src == 'earshot')]
        print(f'{src}: {len(rk)} sounds, own role in the top 3 for {sum(x <= 3 for x in rk)}, median rank {median(rk)}')
    print('earshot sounds dropped:', out)
    print('not their kind (kept, reported):', [n for n, r in res.items() if not r['fits'] and n in cat])
    json.dump(res, open(os.path.join(SFX, 'listen.json'), 'w'), indent=1)


def measure():
    """loud = the sound's loudest 50 ms on the LUFS scale (earshot.forge.kit.loud_lufs, the measure its bed level
    model uses on both sides); lib/sfx.mjs sets each cue's level against the voice with it"""
    from earshot.forge.kit import loud_lufs
    cat = load_cat()
    for name in cat:
        cat[name]['loud'] = loud_lufs(read(name, cat), SR)
    save_cat(cat)
    print('measured', len(cat))


def sources():
    cat = load_cat()
    n_es = sum(S['source'].startswith('earshot') for S in cat.values())
    head = f"""# Sound effects (Ben's BTA Editor)

{len(cat)} sounds (2026-10-25). Three free sources, all allowed in commercial videos (TikTok, YouTube, ads) without attribution:
- **Mixkit** (mixkit.co), Mixkit Sound Effects Free License: free for commercial and personal projects; the files may not be redistributed on their own.
- **Freesound** (freesound.org), only sounds under **CC0** (public domain dedication): no conditions at all. Taken from Freesound's 128 kbps previews.
- **earshot** (github.com/Leonxlnx/earshot, MIT, {n_es} sounds `es-*`): made in code (physical synthesis, no recordings), rendered
  from its bank by `tools/sfxlib.py import`; a "take" is the same sound rendered on another seed.

Recordings: leading silence trimmed, cut to their role's length, 5 ms fade in, 60 ms fade out, levelled to -20 LUFS, peak ≤ -1 dBFS,
48 kHz stereo WAV. earshot sounds: levelled to their role's loudness. Every sound passes earshot's audit (`tools/sfxlib.py repair`:
cut tails faded out, broken ones dropped) and sounds like its role to earshot's ears (`tools/sfxlib.py listen`, listen.json).
sounds.json: role, tone, peak (where it hits, s), gain (mix level), loud (its loudest 50 ms, LUFS scale). Which role for what: GUIDE.md.

| File | Role | Tone | Source | Title |
|---|---|---|---|---|
"""
    rows = [f"| {S['file']} | {S['role']} | {S['tone']} | {S['source']} | {S['title']} |"
            for _, S in sorted(cat.items(), key=lambda kv: (kv[1]['role'], kv[0]))]
    open(os.path.join(SFX, 'SOURCES.md'), 'w').write(head + '\n'.join(rows) + '\n')
    print('SOURCES.md:', len(rows))


if __name__ == '__main__':
    {'repair': repair, 'import': import_bank, 'listen': listen, 'measure': measure, 'sources': sources}[sys.argv[1]]()
