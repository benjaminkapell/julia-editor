"""Kein Bock heute? A motivational supercut in the Diary look (Ben, 2026-10-28: "was motiviert sie, aus ihrem Bett
jetzt zu kommen"), picked from all 45 archived episodes: Michael Berrer, André Schürrle, Kevin Trapp, Lara Vadlau.
raw.mp4 = five episode sections one after another:
    0-38    Berrer   xhs8YJFApu8 2198-2236 s  (close camera; wide 16.76-28.26)
   38-82    Schürrle BaErnReOaGU 4068-4112 s
   82-119   Trapp    7ghfWThyZ2o 1795-1832 s  (camera cuts 90.06, 108.44)
  119-152   Vadlau   fx4tZfr_nkY 2733-2766 s  (a video call: her alone until 136.48, then split screen, she is left)
  152-180   Vadlau   fx4tZfr_nkY 178-206 s    (not used)
Seams inside one person's part only cut silence or skip a half sentence, always on a picture cut."""

SEGS = [(7.95, 9.15),      # Berrer: Die Menschen denken ja immer,
        (11.85, 14.66),    #   man muss sich immer gut fühlen, um performen zu können.
                           #   (his slip "man fühlt sich ... dann auch," between them left out)
        (23.30, 31.53),    #   Weil, sorry, ich habe mich in meinem Leben vielleicht bei 10 Matches so gefühlt, dass alles okay war, wenn überhaupt.
                           #   ("Ich glaube, die Kunst ist es einfach nicht, sich gut zu fühlen und zu performen." left out: too long)
        (46.95, 51.40),    # Schürrle: Wenn ich mir vornehme, jetzt morgen 50 Kilometer zu laufen
        (54.30, 60.10),    #   und nach 10 Kilometern, 100 Prozent, sagt der Kopf: ist okay, wenn du heute 20 machst.
                           #   ("und ich fange an zu laufen" left out)
        (70.30, 71.77),    #   dann laufe ich die 50 Kilometer.   ("Es ist wirklich kein Problem ... 50 Kilometer zu laufen," left out)
        (102.80, 110.52),  # Trapp: Und wir haben oft trainiert ... gehen immer noch 20 Prozent und hat dich dann noch mal gejagt.
        (133.85, 145.95)]  # Vadlau: mit einem Brief habe ich mir sogar aufgehängt ... Dir habe ich es gezeigt.
HOLD = 2.5

MUSIC, MUSIC_AT, MUSIC_LUFS = "music.mp3", 0.0, -20  # Mixkit "I Won't Surrender": steady drive from the first second

# No crop reaches the episodes' own BTA logos (top right in Berrer, Trapp and Vadlau's full frame; in Mark's half in the call).
CROPS = {
    "bc": ((205, 0, 1200, 900), (340, 520), 580, 104),      # Berrer, close: face right, words left
    "sc": ((130, 20, 1100, 825), (330, 540), 560, 104),     # Schürrle: face right, words left
    "tc": ((240, 0, 1100, 825), (330, 560), 560, 104),      # Trapp: face right, words left
    "vf": ((344, 0, 1200, 900), (720, 940), 1100, 104),     # Vadlau alone: words on her dark shirt
    "vs": ((0, 30, 880, 660), (720, 930), 1100, 104),       # Vadlau, her half of the call: words on her dark shirt
}

EXTRA = [(8.02, 8.25, "die"), (8.25, 8.46, "menschen"),  # Whisper stretched Berrer's opening over his slip:
         (11.92, 12.05, "man"), (12.05, 12.20, "muss"), (12.20, 12.35, "sich"), (12.35, 12.54, "immer"),  # timed by ear
         (47.02, 47.30, "wenn"),  # Schürrle's "dass" before it is left out
         (23.36, 23.50, "weil"), (102.86, 102.92, "und")]  # "Weil (sorry)" (YouTube's captions have it), "Und (wir haben)"  # "Weil (sorry)" (YouTube's captions have it), "Und (wir haben)"
DROP = [31.44, 60.08, 110.50]  # Whisper words that start right at a cut: "ach", "Es", "Und"


def shots(o, spoken):
    return [
        (0.0, "broll", dict(file="alarm", at=0.3, color=WHITE)),             # die menschen denken ja immer,
        (o(11.85), "cam", dict(crop="bc", src=11.85)),                       # man muss sich immer gut fühlen, um performen zu können.
        (o(23.30), "broll", dict(file="tennis", at=2.0, color=WHITE)),       # weil sorry, ich habe mich in meinem leben ... 10 matches
        (o(28.60), "cam", dict(crop="bc", src=28.60)),                       # so gefühlt, dass alles okay war, wenn überhaupt.
        (o(46.95), "cam", dict(crop="sc", src=46.95)),                       # wenn ich mir vornehme, jetzt morgen 50 kilometer zu laufen
        (o(54.30), "broll", dict(file="jogger", at=3.0, color=WHITE)),       # und nach 10 kilometern ... wenn du heute 20 machst.
        (o(70.30), "cam", dict(crop="sc", src=70.30)),                       # dann laufe ich die 50 kilometer.
        (o(102.80), "broll", dict(file="gloves", at=2.0, color=WHITE)),      # und wir haben oft trainiert ... es geht nicht mehr.
        (o(105.65), "cam", dict(crop="tc", src=105.65)),                     # und hat er dann immer wieder gesagt,
        (o(107.25), "card", dict(keep=True, lines=[7, 5, 7])),                                # wenn du glaubst, es geht nicht mehr, gehen immer noch 20 prozent ...
        (o(133.85), "cam", dict(crop="vf", src=133.85)),                     # mit einem brief habe ich mir sogar aufgehängt,
        (o(136.45), "card", dict(keep=True, lines=[7, 4, 3])),                                # so quasi, du wirst es nie schaffen, du bist eine verschwendung ...
        (o(140.50), "cam", dict(crop="vs", src=140.50)),                     # den habe ich mir aufgehängt ... dir habe ich es gezeigt.
        (round(spoken, 3), "cam", dict(crop="vs", src=145.95, speed=0.4)),   # her smile, slowed
    ]
