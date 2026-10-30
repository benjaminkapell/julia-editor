"""Huub Stevens (episode bR3ZMOlO_H0 "Huub & Maikel Stevens: Warum Werte MEHR zählen als Taktik") on the day his
father died, when he was 17 (Ben, 2026-10-30: "Emotional: Huub Stevens").
raw.mp4 = a cold open (episode 554.9-556.9 s: "Vater ist tot, Vater ist tot.") + the episode 505-695 s + 2565-2600 s
(Maikel, not used); every time below is raw.mp4 time = the section's time + 2.0. The source's camera cuts (raw.mp4 s):
Mark 10.40-12.87, 56.40-57.87, 69.40-76.87, 90.87-92.40, 110.40-111.87, 114.40-117.40, 126.40-127.87, 131.40-136.40,
186.87-188.40; Huub everywhere else (one camera: face at about x 620, y 400, the bright window on his left)."""

# Mark's question is left out (Ben, 2026-10-28: start when the guest speaks). The hook comes first (Ben judges a clip by
# its first 2 s): the line the story leads to, again in its place later, on a card.
SEGS = [(0.30, 1.76),      # Vater ist tot, Vater ist tot.  (the cold open)
        (15.72, 24.52),    # Das war, wie ich 17 war. Und ich weiß noch gut, der Tag. Er war weg, er war unterwegs.
                           # ("Ja," before it, and the pigeons he raced, after it, are left out)
        (35.58, 47.30),    # Und dann hat meine Mutter gefragt, geh du mal schon die Taubenfutter geben. Und ich vergesse
                           # es nie mehr. Ich bin nach unten gekommen.
                           # (his slip "ja, von ..." in the pause after it is left out)
        (49.14, 53.66),    # Und dann ist meine Mutter mich entgegengekommen, und: Vater ist tot, Vater ist tot.
                           # ("Und so habe ich es gehört und erfahren." after it is left out: Mark's picture, and the
                           # next sentence says it)
        (58.27, 68.20),    # Und dann beim Autounfall waren, glaube ich, vier Leute, die sind da verunglückt.
        (86.32, 90.98),    # Und wir hatten noch einen Bruder von sechs und von vier.
                           # (Mark's "Und ich will jetzt da gar nicht ..." and the older brothers before it are left out)
        (91.58, 94.45),    # Und da musste ich dann direkt für sorgen.  (Mark's "Ja." between them is left out)
        (121.24, 125.80),  # Aber ich muss ehrlich sagen, meine Mutter hat das damals super gemacht.
        (175.96, 186.60)]  # Und nie aufgeben. Nie aufgeben. Das haben sie auch immer gesagt. Kämpfe weiter. Wenn es
                           # nicht läuft, wie du das willst, kämpfe weiter.
HOLD = 3.0

# The window is on the right of the picture: the words sit there, next to his face (Apple Vision: source x 470-1000 in
# every shot). The episode has no logo in its corner.
CROPS = {
    "hm": ((360, 0, 1440, 1080), (1100, 600), 600, 104),     # Huub, medium: face at 110-640, words at 800-1400
    "hc": ((440, 40, 1040, 780), (1110, 560), 560, 104),     # Huub, close: face at 55-775, words at 830-1390
}

FIX = {"meiner": "meine"}  # "meine Mutter" (the episode's captions); Whisper hears "meiner"
DROP = [52.18, 53.00,      # Whisper's "mein" before each "Vater ist tot": short windows hear only "Vater ist tot"
        24.26]             # its "Und" after "unterwegs": that "Und" is said at 25.0, after the cut
EXTRA = [(86.40, 86.64, "und"),    # "Und (wir hatten noch ...)": Whisper put it before the part
         (121.24, 121.50, "aber")]  # "Aber (ich muss ehrlich sagen)": the same


def shots(o, spoken):
    return [
        (0.0, "cam", dict(crop="hc", src=0.30)),                          # vater ist tot, vater ist tot.
        (o(15.72), "cam", dict(crop="hm", src=15.72)),                    # das war, wie ich 17 war.
        (o(17.60), "cam", dict(crop="hc", src=17.60)),                    # und ich weiß noch gut, der tag.
        (o(21.85), "broll", dict(file="road", at=0.5, color=BLUE)),       # er war weg, er war unterwegs.
        (o(35.58), "cam", dict(crop="hc", src=35.58)),                    # und dann hat meine mutter gefragt,
        (o(38.85), "cam", dict(crop="hm", src=38.85)),                    # geh du mal schon die taubenfutter geben.
        (o(43.60), "cam", dict(crop="hc", src=43.60)),                    # und ich vergesse es nie mehr.
        (o(45.88), "broll", dict(file="stairs", at=1.0, color=WHITE)),    # ich bin nach unten gekommen. und dann ist
                                                                          # meine mutter mich entgegengekommen
        (o(52.12), "card", dict(keep=True, lines=[3, 3])),                # vater ist tot, vater ist tot.
        (o(58.27), "broll", dict(file="carwindow", at=9.0, color=WHITE)), # und dann beim autounfall waren, glaube ich, vier leute,
        (o(63.70), "cam", dict(crop="hc", src=63.70)),                    # die sind da verunglückt.
        (o(86.32), "cam", dict(crop="hm", src=86.32)),                    # und wir hatten noch
        (o(88.20), "broll", dict(file="boy", at=4.0, color=LAVENDER)),    # einen bruder von sechs und von vier.
        (o(91.58), "card", dict()),                                       # und da musste ich dann direkt für sorgen.
        (o(121.24), "cam", dict(crop="hm", src=121.24)),                  # aber ich muss ehrlich sagen,
        (o(122.85), "broll", dict(file="mother", at=2.0, color=WHITE)),   # meine mutter hat das damals super gemacht.
        (o(175.96), "cam", dict(crop="hc", src=175.96)),                  # und nie aufgeben.
        (o(177.10), "cam", dict(crop="hm", src=177.10)),                  # nie aufgeben. das haben sie auch immer gesagt.
        (o(180.60), "card", dict()),                                      # kämpfe weiter.
        (o(182.30), "cam", dict(crop="hc", src=182.30)),                  # wenn es nicht läuft, wie du das willst, kämpfe weiter.
        (round(spoken, 3), "cam", dict(crop="hc", src=185.40, speed=0.4)),  # the silent beat: his face, slowed
                                                                          # (Mark's picture comes at 186.87)
    ]
