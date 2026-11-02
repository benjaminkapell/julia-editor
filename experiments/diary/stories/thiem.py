"""Dominic Thiem (episode Rb5NT0huHWI "Seine Oma verkaufte die Wohnung – so wurde Dominic Thiem zum Grand Slam ...") on
what the US Open title did and didn't give him (Ben, 2026-11-02: "Oma + US Open", English as spoken, captions around the
guest like DOAC's Dana White clip, no music, green cards kept plus a text match cut; the card in English, his words).
raw.mp4 = a cold open (episode 4115.40-4122.00 s, "I crashed to the floor of reality ... after the US Open") + the
episode 2490-2620 s + 4075-4220 s; every time below is raw.mp4 time: the first section's time + 6.60. The source's
camera cuts (raw.mp4 s): Mark 6.6-15.4, 23.4-37.9, 48.4-51.4, 62.4-63.9, 77.9-81.4, 84.4-91.4, 128.9-131.9, 213.4-233.9;
the wide shot 15.4-23.4, 105.9-114.4; Thiem everywhere else (one camera: face at about x 500-800, y 220-520)."""

CAPTIONS = "wrap"
MUSIC = None

# The hook comes first (Ben judges a clip by its first 2 s); later the same line again, with the match cut on "US Open".
# Every cut sits in a real pause (below -45 dB; Ben, 2026-11-02: words were chopped). Whisper's word times are off by up
# to 0.1 s here, so the points come from the loudness curve, checked by transcribing the result.
SEGS = [(0.024, 1.88),      # I, I crashed to  (from the pause before his "I, I, I")
        (2.74, 6.46),      # the floor of reality very hard after the US Open.  ("the to" between is left out: he says
                           # "to the to the floor")
        (52.28, 60.75),    # My grandmother had an apartment in a really good area in Vienna and she sold it to finance
                           # my career.  ("No," before it is left out)
        (108.40, 117.80),  # Of course, of course I felt it hundred percent. And then was also like many talks at dinner
                           # where my parents discussed how
        (119.80, 129.407), # how bad the financial situation looks, that no, no summer holidays this year, no skiing
                           # holidays this year.  (the pause before "how bad" is left out)
        (163.30, 178.15),  # Before I won it, I thought that if I'm never gonna win a slam, I'm gonna be unfulfilled,
                           # unfulfilled for the rest of my life. And if I'm gonna win a slam, like the rest of my life is
                           # gonna be amazing. I was really naive, probably also because
                           # ("naive" runs into "probably" without a pause: no clean cut there)
        (179.99, 185.04),  # I was so into my journey, I was not looking left, not looking right.  ("um" and the pause
                           # before it are left out)
        (185.60, 186.18),  # But then  ("yeah" after it is left out)
        (187.024, 188.88), # I, I crashed to
        (189.74, 193.46),  # the floor of reality very hard after the US Open.
        (236.10, 250.334)] # US Open title is unbelievable and I love like the trophies at home and I love to, to look at
                           # it. But at the end what is worth so much more in life in general are all the experiences.
HOLD = 3.0

# tm = the camera's whole height (as DOAC's wide shot: the face about a quarter of the height), tc = close (the face
# about 0.42 of the height). The episode's logo sits top right at x > 1750: both crops leave it out.
CROPS = {
    "tm": ((0, 0, 1440, 1080), (720, 540), 900, 76),
    "tc": ((200, 55, 933, 700), (720, 540), 900, 76),
    "wide": ((0, 120, 1120, 840), (720, 540), 900, 76),  # the wide shot: Thiem and the shelves, Mark left out
}

# Whisper hears "U", ".S", "Open" and "use open": shown as one "US Open"
DROP = [6.00, 6.20, 6.30, 193.00, 193.20, 193.30, 236.38, 236.98,
        129.18,  # "so" after "this year": said after the cut
        242.80,  # the second "to" of "love to, to look": the caption shows it once
        186.02,  # "yeah" after "but then": said after the cut
        60.30, 60.52,  # Mark's quiet "really?" over the end of "career" (no clean cut between them): no caption
        0.20, 187.20]  # his first "I" of "I, I": the caption shows one
# Whisper puts these before their part ("but", "before"): set by hand
EXTRA = [(6.00, 6.46, "US Open"), (193.00, 193.46, "US Open"), (236.38, 237.10, "US Open"),
         (185.64, 185.78, "but"), (163.32, 163.70, "before")]
FIX = {"vienna": "Vienna"}

# the match cut's pages: his own words (English, as spoken), "US Open" in the middle of every page
MATCH = dict(
    focal="US Open",
    around=[("crashed to the floor of reality very hard after the", "and also the time after"),
            ("for me it was kind of a fulfillment, the", "title, but it could have"),
            ("I mean like the", "title is unbelievable and I love"),
            ("very hard after the", ". I see everything as a big journey")],
    text=["Before I won it, I thought that if I'm never gonna win a slam, I'm gonna be unfulfilled for the rest of my "
          "life.", "And if I'm gonna win a slam, the rest of my life is gonna be amazing.", "I was really naive.",
          "My grandmother had an apartment in a really good area in Vienna.",
          "She sold it to finance my career.", "No summer holidays this year.", "No skiing holidays this year.",
          "I see this journey worth much more than a single title could ever be.",
          "I love the trophies at home.", "What is worth so much more in life are all the experiences."],
)


def shots(o, spoken):
    return [
        (0.0, "cam", dict(crop="tc", src=0.024)),                           # i crashed to the floor of reality ...
        (o(52.28), "cam", dict(crop="tm", src=52.28)),                     # my grandmother had an apartment in a
                                                                           # really good area in vienna and she sold it
        (o(58.60), "broll", dict(file="mk48789", at=1.0)),                 # to finance my career.  (2 s, Ben: shorter)
        (o(108.40), "cam", dict(crop="wide", src=108.40)),                 # of course, of course i felt it hundred
                                                                           # percent.  (Thiem between the two B-rolls)
        (o(111.60), "broll", dict(file="mk23439", at=0.3, crop=(0, 0, 960, 720))),  # and then was also like many
                                                                           # talks at dinner  (3 s, Ben: shorter)
        (o(114.45), "cam", dict(crop="tm", src=114.45)),                   # where my parents discussed how, how bad
                                                                           # the financial situation looks, that no,
        (o(123.45), "card", dict(text=[(123.74, "No summer holidays this year."),
                                       (125.86, "No skiing holidays this year.")])),  # no summer holidays ...
        (o(163.30), "cam", dict(crop="tc", src=163.30)),                   # before i won it ... for the rest of my life.
        (o(171.70), "broll", dict(file="Pu1tk569U8w", at=988.7, crop=(240, 0, 1440, 1080))),  # and if i'm gonna win
                                                                           # a slam, ... gonna be amazing.  (US Open
                                                                           # 2020: Thiem on his back after the last point)
        (o(176.05), "cam", dict(crop="tm", src=176.05)),                   # i was really naive, probably also because
                                                                           # i was so into my journey,
        (o(181.00), "cam", dict(crop="tc", src=181.00)),                   # i was not looking left, not looking right.
        (o(185.60), "cam", dict(crop="tm", src=185.60)),                   # but then i crashed to the floor of reality
        (o(191.00), "match", dict(MATCH)),                                 # very hard after the US Open.
        (o(236.10), "broll", dict(file="Pu1tk569U8w", at=994.0, crop=(80, 0, 1440, 1080))),  # US Open title is
                                                                           # unbelievable  (his hands over his face)
        (o(238.90), "broll", dict(file="Pu1tk569U8w", at=1012.0, crop=(200, 0, 1440, 1080))),  # and i love like the
                                                                           # trophies at home  (the trophy, close)
        (o(243.40), "cam", dict(crop="tm", src=243.40)),                   # look at it. but at the end
        (o(244.85), "cam", dict(crop="tc", src=244.85)),                   # what is worth so much more ... experiences.
        (round(spoken, 3), "cam", dict(crop="tc", src=250.334, speed=0.4)),  # the silent beat: his face, slowed
    ]
