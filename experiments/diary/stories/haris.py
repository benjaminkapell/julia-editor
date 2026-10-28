"""Haris Tabaković (episode IPwNtyQnBXU "Mit 26 abgeschrieben und vertragslos, heute Nationalheld"), the motivational
version of the Diary look (Ben, 2026-10-28: "muss schon echt knackig sein", 30-40 s): low point -> turning point ->
payoff. raw.mp4 = the episode's 1330-1400 s, then 3315-3370 s (from 70.0 s on).
The source's camera cuts (raw.mp4 s): Haris close 17.36-29.40, Haris medium 30.92-37.60, Mark 37.60-40.40, Haris
medium 40.40-55.64, close to 70.00; Haris medium 71.28-90.72, Mark 113.00-114.64, Haris medium after."""

SEGS = [(21.58, 28.62),    # Ich wollte einfach nach Hause und ich bin bewusst in die Arbeitslosigkeit reingegangen. ... was kommt.
        (33.80, 50.36),    # Danach kam der Moment ... Mark: Und wieso hast du sie nicht beendet? ... eine Phase bleibt eine Phase.
                           # (his slip "und da, sorry, da" before it is left out)
        (52.70, 56.95),    # ich gebe nicht auf, ich versuche nochmal, ich gebe nochmal alles dafür
                           # ("Und das war für mich in dem Moment, weißt du was," before it is left out)
        (86.68, 90.80),    # Ich habe nie, nie diesen Druck gespürt wie vor diesem Elfmeter.
        (114.62, 119.14)]  # Und dann Qualifikation. Dann hast du es geschafft. Dann siehst du all deine Familie weinen.
HOLD = 3.5  # the crowd, the music at full

# Mixkit "Possible Dreams": quiet for 22 s, then the full band comes in; it comes in on "ich gebe nicht auf"
MUSIC, MUSIC_HIT, MUSIC_LUFS = "music.mp3", (52.74, 22.05), -20  # (raw.mp4 s, track s): "ich" of "ich gebe nicht auf"

# No crop reaches past x 1580 above y 245: the episode's own BTA logo sits in its top right corner.
CROPS = {
    "hc": ((160, 22, 1200, 900), (340, 520), 560, 104),     # Haris, close camera: face right, words left
    "hm": ((244, 20, 1100, 825), (360, 540), 620, 104),     # Haris, medium camera
    "ht": ((424, 73, 880, 660), (320, 600), 520, 104),      # Haris, medium camera, tight
    "mk": ((223, 115, 1200, 900), (330, 520), 560, 104),    # Mark
}

FIX = {"gespült": "gespürt", "meta": "elfmeter"}  # Whisper: "gespült", "Meta"; he says "gespürt", "Elfmeter"
EXTRA = [(21.66, 21.72, "ich"), (52.74, 53.30, "ich"), (114.66, 114.82, "und")]  # their first words, which Whisper put just before the cut


def shots(o, spoken):
    return [
        (0.0, "cam", dict(crop="hc", src=21.58)),                              # ich wollte einfach nach hause und ich bin bewusst ...
        (o(25.75), "broll", dict(file="bench", at=2.0, color=BLUE)),           # ich habe meinen vertrag aufgelöst und ... gewartet, was kommt.
        (o(33.80), "broll", dict(file="locker", at=1.5, color=LAVENDER)),      # danach kam der moment, wo ich überlegt habe, meine karriere zu beenden.
        (o(37.60), "cam", dict(crop="mk", src=37.60, color=GREEN)),            # und wieso hast du sie nicht beendet?
        (o(40.40), "cam", dict(crop="hm", src=40.40)),                         # weil für mich aufgeben
        (o(44.62), "cam", dict(crop="ht", src=44.62)),                         # ist für mich endgültig.
        (o(47.20), "card", dict(keep=True)),                                   # aber eine phase bleibt eine phase.
        (o(52.70), "cam", dict(crop="hm", src=52.70)),                         # ich gebe nicht auf, (the music comes in)
        (o(54.12), "broll", dict(file="runner", at=4.0, color=WHITE)),         # ich versuche nochmal, ich gebe nochmal alles dafür
        (o(86.68), "broll", dict(file="spot", at=1.0, color=WHITE)),           # ich habe nie, nie diesen druck
        (o(88.50), "broll", dict(file="runup", at=0.6, color=WHITE)),          # gespürt wie vor diesem elfmeter.
        (o(114.62), "broll", dict(file="net", at=2.5, color=WHITE)),           # und dann qualifikation. dann hast du es geschafft.
        (o(117.30), "cam", dict(crop="hm", src=117.30)),                       # dann siehst du all deine familie weinen.
        (round(spoken, 3), "broll", dict(file="crowd", at=6.0, color=WHITE)),  # the crowd, the music at full
    ]
