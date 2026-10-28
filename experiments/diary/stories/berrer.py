"""Michael Berrer (episode xhs8YJFApu8, raw.mp4 = 1095-1330 s) on crying alone in hotel rooms (Ben, 2026-10-27)."""

# the spoken parts, in seconds of raw.mp4: whole sentences only (Ben's rule: never cut spoken words)
SEGS = [(83.94, 89.10),    # über Angst und Trauer haben wir nie geredet. Es gab unzählige Stunden ... geheult habe.
        (89.30, 109.62),   # Aber nicht, weil ich verloren habe ... Super, ist ja toll hier.
        (128.80, 147.85)]  # Mark: Wie einsam ist denn das Leben als Tennisprofi? ... nicht mit meiner Frau, mit niemandem.
HOLD = 1.6  # the silent beat at the end (music only)

# crops of the 1920x1080 episode (x, y, w, h); text anchor (centre x, centre y), max width, font size.
# No crop reaches past x 1645: the episode's own BTA logo sits in its top right corner.
CROPS = {
    "bm": ((72, 0, 1440, 1080), (380, 450), 650, 104),     # Berrer, medium: face right, words left
    "bc": ((640, 103, 1000, 750), (1080, 470), 660, 104),    # Berrer, close: face left, words right
    "bt": ((650, 130, 960, 720), None, 0, 0),               # Berrer, tight: the silent end
    "wide": ((205, 0, 1440, 1080), (720, 560), 900, 100),   # both at the table
    "mark": ((150, 0, 1440, 1080), (750, 870), 760, 104),   # Mark, close: on his dark jumper (the wall is white)
}

FIX = {"treu": "traurig"}  # Whisper heard "treu"; he says "traurig" (YouTube's captions agree)
EXTRA = [(104.68, 104.98, "also")]  # a soft "also" Whisper's word list skipped (YouTube's captions have it)


def shots(o, spoken):
    """(out start, kind, what); each runs until the next one starts"""
    return [
        (0.0, "cam", dict(crop="bm", src=83.94)),
        (o(85.75), "cam", dict(crop="bc", src=85.75)),                     # es gab unzählige stunden ...
        (o(89.30), "cam", dict(crop="bm", src=89.30)),                     # aber nicht, weil ich verloren habe
        (o(91.00), "broll", dict(file="beijing", at=0.4, color=BLUE)),     # sondern weil ich war gerade in beijing ...
        (o(94.04), "broll", dict(file="shanghai", at=0.5, color=BLUE)),    # und musste zehn tage in beijing und shanghai bleiben
        (o(97.12), "cam", dict(crop="bc", src=97.12)),                     # bis zu meinem nächsten match
        (o(98.50), "broll", dict(file="family", at=6.0, color=LAVENDER)),  # meine family war aber daheim und meine freunde
        (o(101.50), "card", dict()),                                       # das hat mich unglaublich traurig gemacht
        (o(103.40), "broll", dict(file="phone", at=2.0, color=BLUE)),      # und dann hat man telefoniert
        (o(104.62), "cam", dict(crop="wide", src=104.62)),                 # (also) und wie geht's dir? ... super, ist ja toll hier
        (o(128.94), "cam", dict(crop="mark", src=128.94, color=GREEN)),    # wie einsam ist denn das leben als tennisprofi?
        (o(131.44), "cam", dict(crop="bm", src=131.44)),                   # (he thinks) also ich finde durchaus
        (o(133.70), "broll", dict(file="lonely", at=3.0, color=LAVENDER)), # dass da sehr viel einsamkeit ist
        (o(135.16), "broll", dict(file="crowd", at=2.0, color=BLUE)),      # und menschen sind nun mal soziale wesen
        (o(137.68), "card", dict()),                                       # und das hat mir manchmal schon wehgetan ...
        (o(142.20), "cam", dict(crop="bc", src=142.20)),                   # und da habe ich aber mit niemandem drüber geredet ...
        (round(spoken, 3), "cam", dict(crop="bt", src=131.45, speed=0.4)), # the silent beat
    ]
