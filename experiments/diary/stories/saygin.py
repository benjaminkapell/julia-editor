"""Saygin Yalçin (episode usEpjf7YiPU "Was der Fußball mir beigebracht hat", raw.mp4 = 2900-3090 s) on the price of
success: 17 years away from his family, and the number over everyone's head counting down (Ben, 2026-10-28).
The source's camera cuts (raw.mp4 s): Mark until 36.76, Saygin to 52.76, wide to 61.76, ... Saygin 81.26-97.26,
wide to 106.76, Saygin to 122.76, Mark to 124.26, Saygin after. A camera shot only runs where its person is on."""

# Ben, 2026-10-28: start when the guest starts, cut his slips. Each seam sits on a picture cut.
SEGS = [(41.05, 55.45),    # Mein ... größtes Regret ... seit 17 Jahren, also das ist, glaube ich, das, was ich bereuen werde.
                           # (Mark's question and "Der größte Preis, ich glaube, das ist auch" before it are left out)
        (87.90, 110.78),   # Es gibt immer diesen einen Moment ... stell dir vor, du würdest
                           # (his "Ja," at 87.2 before it is left out: a filler)
        (112.80, 119.87),  # die Anzahl der Momente sehen, wie oft du diese Person nochmal treffen würdest
                           # (the slip "die Zahl," before it is left out)
        (120.80, 138.90)]  # Über deinem Kopf steht eine Zahl ... das letzte Mal, dass du diese Person sehen wirst.
                           # ("auf dem Kopf." before it is left out: the next sentence says it)
HOLD = 2.0

# The studio is bright (a big window): the words sit next to the face, on the window, with the glow behind them.
# No crop reaches past x 1635 above y 210: the episode's own BTA logo sits in its top right corner.
CROPS = {
    "sm": ((195, 0, 1440, 1080), (370, 470), 660, 104),      # Saygin, medium: face right, words left
    "sc": ((440, 150, 1000, 750), (360, 560), 640, 104),     # Saygin, close: face right, words left
    "mm": ((0, 0, 1440, 1080), (1080, 470), 640, 104),       # Mark, medium: face left, words right
    "mc": ((250, 120, 1000, 750), (1060, 470), 660, 104),    # Mark, close
}

LATE = {106.34: 106.76}  # "und (dann hatte ich ...)" shows when the picture cuts to him, not on the card before
DROP = [110.74, 119.84]  # Whisper's "die" (of the cut "die Zahl") and "auf" (of the cut "auf dem Kopf") land inside a part
EXTRA = [(112.86, 112.98, "die")]  # "die (Anzahl)": Whisper put it before the cut


def shots(o, spoken):
    return [
        (0.0, "cam", dict(crop="sm", src=41.05)),                        # mein ... (he thinks)
        (o(42.60), "cam", dict(crop="sc", src=42.60)),                   # größtes regret, das was ich bedauern werde ...
        (o(46.97), "broll", dict(file="family", at=3.0, color=LAVENDER)),# dass ich von meiner familie
        (o(49.55), "broll", dict(file="plane", at=6.0, color=BLUE)),     # weit weg bin, also seit 17 jahren
        (o(52.10), "card", dict(keep=True)),                             # also das ist, glaube ich, das, was ich bereuen werde.
        (o(87.90), "cam", dict(crop="sm", src=87.90)),                   # es gibt immer diesen einen moment,
        (o(91.90), "cam", dict(crop="sc", src=91.90)),                   # wo du etwas zum letzten mal machst, aber du weißt es nicht.
        (o(97.10), "broll", dict(file="lift", at=4.0, color=LAVENDER)),  # also zum letzten mal, wo du dein kind aufhebst.
        (o(101.15), "broll", dict(file="hug", at=2.6, color=WHITE, dim=0.09)),      # zum letzten mal, wo du deine mama oder deinen papa umarmst,
        (o(104.25), "card", dict()),                                     # aber du weißt es nicht.
        (o(106.80), "cam", dict(crop="sm", src=106.80)),                 # und dann hatte ich mal dieses gedankenexperiment ...
        (o(112.80), "cam", dict(crop="sc", src=112.80)),                 # die anzahl der momente sehen,
        (o(116.50), "broll", dict(file="crowd", at=1.0, color=WHITE, dim=0.06)),    # wie oft du diese person nochmal treffen würdest
        (o(120.80), "cam", dict(crop="sm", src=120.80)),                 # über deinem kopf steht eine zahl (a seam: the cut is here)
        (o(122.78), "broll", dict(file="hourglass", at=2.5, color=WHITE, anchor=(1060, 540), maxw=620)),  # und die geht halt immer runter.
                                                                         # (the source is on Mark, then back on Saygin mid-line)
        (o(124.72), "card", dict(keep=True)),                            # vier, drei, zwei, eins.
        (o(127.15), "cam", dict(crop="sc", src=127.15)),                 # dann würdest du ganz anders leben.
        (o(129.20), "broll", dict(file="goodbye", at=15.0, color=LAVENDER)),  # stell dir, du siehst einen menschen, den du magst,
        (o(131.42), "card", dict()),                                     # und da steht einfach null.
        (o(134.60), "cam", dict(crop="sc", src=134.60)),                 # das heißt, du weißt, das ist das letzte mal ...
        (round(spoken, 3), "cam", dict(crop="sc", src=138.90, speed=0.4)),  # the silent beat: the same shot, slowed
    ]
