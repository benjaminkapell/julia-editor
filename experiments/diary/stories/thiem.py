"""Dominic Thiem (episode Rb5NT0huHWI "Seine Oma verkaufte die Wohnung – so wurde Dominic Thiem zum Grand Slam ...") on
what the US Open title did and didn't give him (Ben, 2026-11-02: "Oma + US Open", English as spoken, captions around the
guest like DOAC's Dana White clip, no music, green cards kept plus a text match cut).
raw.mp4 = a cold open (episode 4115.70-4122.00 s, "I crashed to the floor of reality ... after the US Open") + the
episode 2490-2620 s + 4075-4220 s; every time below is raw.mp4 time: the first section's time + 6.30. The source's
camera cuts (raw.mp4 s): Mark 6.3-15.1, 23.1-37.6, 48.1-51.1, 62.1-63.6, 77.6-81.1, 84.1-91.1, 128.6-131.6, 213.1-233.6;
the wide shot 15.1-23.1, 105.6-114.1; Thiem everywhere else (one camera: face at about x 500-800, y 220-520)."""

CAPTIONS = "wrap"
MUSIC = None

# The hook comes first (Ben judges a clip by its first 2 s); later the same line again, with the match cut on "US Open".
# The cut points sit in the pauses of the loudness curve (Whisper's word times are off by up to 0.1 s here).
SEGS = [(0.22, 1.58),      # I crashed to  (the last of his "I, I, I")
        (2.44, 6.16),      # the floor of reality very hard after the US Open.  ("the to" between is left out: he says
                           # "to the to the floor")
        (51.93, 60.44),    # My grandmother had an apartment in a really good area in Vienna and she sold it to finance
                           # my career.  ("No," before it is left out)
        (108.10, 117.50),  # Of course, of course I felt it hundred percent. And then was also like many talks at dinner
                           # where my parents discussed how
        (119.50, 129.10),  # how bad the financial situation looks, that no, no summer holidays this year, no skiing
                           # holidays this year.  (the pause before "how bad" is left out)
        (163.00, 176.74),  # Before I won it, I thought that if I'm never gonna win a slam, I'm gonna be unfulfilled,
                           # unfulfilled for the rest of my life. And if I'm gonna win a slam, like the rest of my life is
                           # gonna be amazing. I was really naive.
        (185.30, 185.88),  # But then  ("probably also because I was so into my journey ..." before it is left out)
        (187.22, 188.58),  # I crashed to  ("yeah, I, I" before it is left out)
        (189.44, 193.16),  # the floor of reality very hard after the US Open.
        (235.90, 250.03)]  # US Open title is unbelievable and I love like the trophies at home and I love to, to look at
                           # it. But at the end what is worth so much more in life in general are all the experiences.
HOLD = 3.0

# tm = the camera's whole height (as DOAC's wide shot: the face about a quarter of the height), tc = close (the face
# about 0.42 of the height). The episode's logo sits top right at x > 1750: both crops leave it out.
CROPS = {
    "tm": ((0, 0, 1440, 1080), (720, 540), 900, 76),
    "tc": ((200, 55, 933, 700), (720, 540), 900, 76),
}

# Whisper hears "U", ".S", "Open" and "use open": shown as one "US Open"
DROP = [5.70, 5.90, 6.00, 192.70, 192.90, 193.00, 236.08, 236.68,
        128.88,  # "so" after "this year": said after the cut
        242.50,  # the second "to" of "love to, to look": the caption shows it once
        185.72,  # "yeah" after "but then": said after the cut
        60.00, 60.22]  # Mark's "really? yeah" after "career": Whisper's times, the audio ends on "career"
# Whisper puts these before their part (the last "I" of "I, I, I", "but", "before"): set by hand
EXTRA = [(5.70, 6.25, "US Open"), (192.70, 193.25, "US Open"), (236.08, 236.80, "US Open"),
         (0.24, 0.40, "i"), (187.24, 187.40, "i"), (185.34, 185.48, "but"), (163.02, 163.40, "before")]
FIX = {"vienna": "Vienna"}

# the match cut's pages: his story in German, "US Open" in the middle of every page
MATCH = dict(
    focal="US Open",
    around=[("sehr hart nach den", "auf dem Boden der Realität"), ("Und dann kamen die", "– und danach die Leere."),
            ("der Titel bei den", "war kein Glück für immer."), ("Ich dachte, nach den", "wird alles fantastisch.")],
    text=["Bevor ich ihn gewonnen habe, dachte ich: Wenn ich nie einen Slam gewinne, bin ich für den Rest meines Lebens "
          "unerfüllt.", "Und wenn ich einen gewinne, wird der Rest meines Lebens fantastisch.", "Ich war wirklich naiv.",
          "Meine Oma hatte eine Wohnung in einer richtig guten Gegend in Wien.",
          "Sie hat sie verkauft, um meine Karriere zu finanzieren.", "Kein Sommerurlaub dieses Jahr.",
          "Kein Skiurlaub dieses Jahr.", "Die Reise ist so viel mehr wert als ein einzelner Titel.",
          "Ich liebe die Pokale zu Hause."],
)


def shots(o, spoken):
    return [
        (0.0, "cam", dict(crop="tc", src=0.22)),                           # i crashed to the floor of reality ...
        (o(51.93), "cam", dict(crop="tm", src=51.93)),                     # my grandmother had an apartment in a
                                                                           # really good area in vienna
        (o(57.05), "broll", dict(file="mk48789", at=1.0)),                 # and she sold it to finance my career.
        (o(108.10), "broll", dict(file="mk23439", at=0.3, crop=(0, 0, 960, 720))),  # of course i felt it hundred
                                                                           # percent. and then ... talks at dinner
        (o(114.60), "cam", dict(crop="tm", src=114.60)),                   # where my parents discussed how, how bad
                                                                           # the financial situation looks, that no,
        (o(123.15), "card", dict(text=[(123.44, "Kein Sommerurlaub dieses Jahr."),
                                       (125.56, "Kein Skiurlaub dieses Jahr.")])),  # no summer holidays ...
        (o(163.00), "cam", dict(crop="tc", src=163.00)),                   # before i won it ... for the rest of my life.
        (o(171.40), "broll", dict(file="Pu1tk569U8w", at=988.7, crop=(240, 0, 1440, 1080))),  # and if i'm gonna win
                                                                           # a slam, ... gonna be amazing.  (US Open
                                                                           # 2020: Thiem on his back after the last point)
        (o(175.75), "cam", dict(crop="tm", src=175.75)),                   # i was really naive.
        (o(185.30), "cam", dict(crop="tc", src=185.30)),                   # but then i crashed to the floor of reality
        (o(190.70), "match", dict(MATCH)),                                 # very hard after the US Open.
        (o(235.90), "broll", dict(file="Pu1tk569U8w", at=994.0, crop=(80, 0, 1440, 1080))),  # US Open title is
                                                                           # unbelievable  (his hands over his face)
        (o(238.60), "broll", dict(file="Pu1tk569U8w", at=1012.0, crop=(200, 0, 1440, 1080))),  # and i love like the
                                                                           # trophies at home  (the trophy, close)
        (o(243.10), "cam", dict(crop="tm", src=243.10)),                   # look at it. but at the end
        (o(244.55), "cam", dict(crop="tc", src=244.55)),                   # what is worth so much more ... experiences.
        (round(spoken, 3), "cam", dict(crop="tc", src=250.03, speed=0.4)),  # the silent beat: his face, slowed
    ]
