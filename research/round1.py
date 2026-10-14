# Round 1 of the library expansion (2026-10-14): 25 briefs, each built for a real BTA moment.
# Ben cut round 1 to 10 (the 10 in library/briefs.json); the other 15 wait in research/backlog.json.
# 15 fill gaps found in 69 transcribed BTA Shorts (research/transcripts), 10 adapt HyperFrames blocks (research/hyperframes).
# python3 research/round1.py  -> appends the briefs to library/briefs.json (skips slugs already there)
import json

HF = 'research/hyperframes/'
def M(short, start, end, title, quote, place='bottom'):
    return {'short': short, 'start': start, 'end': end, 'title': title, 'quote': quote, 'place': place}

T = lambda label: {'type': 'text', 'label': label}
L = lambda label, n: {'type': 'lines', 'label': label, 'max': n}
S = lambda label, opts: {'type': 'select', 'label': label, 'options': opts}

B = [
# ---------------- gaps from real BTA moments ----------------
{'slug': 'penalty-shootout', 'kind': 'sport', 'type': 'cutaway', 'name': 'Penalty shootout',
 'concept': 'A broadcast penalty-shootout tracker. Two rows (team names in style.cond caps, small colour chip), five round markers each. The kicks resolve one by one alternating between the teams, each marker landing as a filled accent dot (scored) or a crossed-out hollow ring (missed), with a tiny goal-net tick. The decisive kick is held back: a beat of stillness, then it lands and the winning row lights up, the losing decisive marker gets a slow red-free treatment (ink outline, struck through). Optional final score "5:4 i.E." slides in under the rows. Feels like a UEFA/FIFA broadcast bug, grid-perfect, tabular.',
 'fields': {'home': T('Team A (≤ 12)'), 'away': T('Team B (≤ 12)'), 'homeKicks': T('Team A kicks, e.g. xxxxo (x = scored, o = missed)'), 'awayKicks': T('Team B kicks, e.g. xxxxx'), 'result': T('Result line, e.g. 5:4 i.E.'), 'label': T('Label (competition, year)')},
 'sample': {'home': 'BRASILIEN', 'away': 'DEUTSCHLAND', 'homeKicks': 'xxxxx', 'awayKicks': 'xxxxo', 'result': '5:4 i.E.', 'label': 'OLYMPIA-FINALE · RIO 2016'},
 'use': 'A penalty shootout, a decisive penalty, scoring or missing from the spot: who scored, who missed, how it ended.',
 'min': 2.2, 'max': 4.0,
 'moment': M('Hl6Sb9BiN2s', 31.8, 35.6, 'Everyone doing their own thing, on their phones, watching the NBA', 'Ich habe Olympisches Finale als Einziger verschossen und Brasilien ist Olympiasieger geworden.')},

{'slug': 'phone-message', 'kind': 'business', 'type': 'cutaway', 'name': 'Phone message',
 'concept': 'The message that changed everything. A minimal, unbranded phone (simple rounded slab drawn in code, no Apple/Android chrome) rises into frame; a notification or message bubble slides in with a soft haptic bounce: sender name, the message text typed in or revealed line by line, a time stamp. Mode "message" = chat bubble, "call" = incoming call screen with the caller name and a pulsing accept ring, "mail" = an email card with subject line. A short beat on the key line (accent underline draws under it). Calm, real, slightly tense, no emoji.',
 'fields': {'mode': S('Kind', ['message', 'call', 'mail']), 'sender': T('From (name, team, company)'), 'text': T('Message / subject (≤ 70 chars)'), 'time': T('Time stamp, e.g. 07:42')},
 'sample': {'mode': 'message', 'sender': 'Team Office', 'text': 'Hey Marcel, kommst du bitte nochmal in die Facility?', 'time': '07:42'},
 'use': 'A message, call or email that changed things: getting cut, signed, invited or turned down ("dann kam die Nachricht", "McLaren rief an", "ich habe eine E-Mail geschrieben").',
 'min': 2.0, 'max': 4.0,
 'moment': M('e0AoT-_e2_E', 32.6, 37.8, 'Marcel Dabo: Mindset role model', 'Zwei Wochen später habe ich dann die Nachricht bekommen auf meinem Handy: Hey Marcel, kommst du bitte nochmal in die Facility?')},

{'slug': 'injury-report', 'kind': 'sport', 'type': 'cutaway', 'name': 'Injury report',
 'concept': 'A sports-medicine injury card. A clean, anatomical-but-simple athlete silhouette (front view, line drawing in ink, drawn on with a stroke) and a pulsing accent marker on the injured body part (head, shoulder, knee, ankle, hamstring, back). A callout line draws from the marker to the diagnosis in style.display ("2× GEHIRNERSCHÜTTERUNG"), with a status row below in style.cond (e.g. "AUSFALL: 9 MONATE"). Premium, clinical, broadcast medical-desk feel; no blood, no red, no gore.',
 'fields': {'part': S('Body part', ['head', 'shoulder', 'back', 'hamstring', 'knee', 'ankle']), 'diagnosis': T('Diagnosis (≤ 26 chars)'), 'status': T('Status line, e.g. AUSFALL: 6 MONATE')},
 'sample': {'part': 'head', 'diagnosis': '2× Gehirnerschütterung', 'status': 'KARRIERE AUF DER KIPPE'},
 'use': 'An injury: a torn ligament (Kreuzbandriss), a concussion, a long time out, a body that broke down, the injury that changed a career.',
 'min': 2.0, 'max': 3.8,
 'moment': M('FLphcxYpJr8', 27.9, 31.7, 'Defended against Messi and CR7', 'Zwei Gehirnerschütterungen, die mich eigentlich komplett rausgeworfen haben.')},

{'slug': 'tennis-score', 'kind': 'sport', 'type': 'cutaway', 'name': 'Tennis score bug',
 'concept': 'A tennis broadcast scoreboard (Mark\'s own sport). Two player rows (surname caps in style.cond, a small serve dot on the server), set columns that fill in one by one with games (tabular digits, the set winner\'s digit bold), and a live points box at the end (15, 30, 40, AD) that ticks over. A thin accent rail on the leading row. Optional time label ("41 MIN") in a small strip. Looks like a premium ATP/Grand Slam TV graphic, not a toy.',
 'fields': {'p1': T('Player 1 surname'), 'p2': T('Player 2 surname'), 'sets1': T('Player 1 games per set, e.g. 0 5'), 'sets2': T('Player 2 games per set, e.g. 6 5'), 'points': T('Points now, e.g. 15:30 (optional)'), 'server': S('Serving', ['p1', 'p2']), 'label': T('Label (tournament, round, time)')},
 'sample': {'p1': 'BERRER', 'p2': 'NADAL', 'sets1': '0 0', 'sets2': '6 5', 'points': '15:30', 'server': 'p2', 'label': 'MONTE CARLO · NACH 41 MIN'},
 'use': 'A tennis match score: sets and games, a set lost 1:6, a match point, a comeback in tennis, "41 Minuten später stand es 0:6, 0:5".',
 'min': 2.0, 'max': 3.8,
 'moment': M('FWz11L_Yyv8', 34.6, 37.8, 'Messing with Nadal? Bad idea...', '41 Minuten später stand es 0:6, 0:5. 15:30.')},

{'slug': 'rank-climb', 'kind': 'sport', 'type': 'cutaway', 'name': 'World ranking climb',
 'concept': 'A world-ranking climb. A tall vertical rank ladder (tick marks, a few labelled steps: 150, 100, 50, 1) with a "Top 100" style threshold line. The athlete\'s marker (name tag in style.cond) starts low at the first rank and climbs in springy steps through each stop, the big rank number rolling down like an odometer ("Nr. 127" → "51" → "42"), each stop with a small time label. The threshold line flashes accent when crossed. Ends on the final rank, big.',
 'fields': {'name': T('Name (≤ 14)'), 'ranks': T('Ranks in order, e.g. 127 51 42'), 'steps': L('Time label per rank (optional)', 4), 'list': T('Ranking name, e.g. ATP-WELTRANGLISTE'), 'line': T('Threshold, e.g. 100 (optional)')},
 'sample': {'name': 'BERRER', 'ranks': '127 51 42', 'steps': ['Doha', '+5 Monate', 'Karrierehoch'], 'list': 'ATP-WELTRANGLISTE', 'line': '100'},
 'use': 'Climbing a ranking: world ranking, FIFA ranking, top 100, "five months later I was 51 in the world", moving up a list over time.',
 'min': 2.2, 'max': 4.0,
 'moment': M('zWQUW_zXNoY', 37.0, 42.5, 'Beating NADAL as World No. 127', 'Lass uns doch mal dein Ziel anpassen. Fünf Monate später war ich 51 der Welt und dann 42.')},

{'slug': 'day-schedule', 'kind': 'mindset', 'type': 'cutaway', 'name': 'A day in the life',
 'concept': 'A 24-hour day as a premium timeline: a horizontal or ring clock (pick what reads best in the half size) where coloured blocks fill in hour by hour as a clock hand sweeps: each block is a part of the day with a short label (BANK, ZUG, TRAINING, LERNEN, SCHLAF) and its hours. The block the story is about gets the accent; the others are ink/muted. A big total at the end ("14 h unterwegs"). Calm, structured, precise, like a training-science chart.',
 'fields': {'blocks': L('Blocks as "07–16 Bank" (start–end label), 2-6', 6), 'total': T('Total line (optional), e.g. 14 h unterwegs'), 'accent': T('Block to highlight (label)')},
 'sample': {'blocks': ['07–16 Bank', '16–18 Zug', '18–20 Training', '20–21 Lernen'], 'total': '7 bis 21 Uhr unterwegs', 'accent': 'Training'},
 'use': 'How a day looked: double life between job and sport, a training day, "7 to 4 at work, then train at 6", schedules, routines with clock times.',
 'min': 2.4, 'max': 4.2,
 'moment': M('Cofe87vgxkY', 7.8, 18.0, 'From Banking Apprentice to the Bundesliga', 'Mein Leben war sieben bis vier Arbeiten im Anzug. Vier Uhr nach Hause, Zug, eine Stunde nach Bern, 18 Uhr war Training.')},

{'slug': 'dot-grid', 'kind': 'business', 'type': 'cutaway', 'name': 'Dot grid (X of Y)',
 'concept': 'A unit chart that makes a share physical: a big grid of small dots (one dot = one person / N people) assembles in a quick ripple, then the subset lights up in accent in a second ripple (optionally a third, smaller subset in a stronger accent), with counters rolling beside them ("60–70 über 1 Mio. €", "20 über 2 Mio. €"). Title in style.display above. The scarcity should be felt instantly. Editorial data-journalism quality (NYT/Bloomberg), tabular numerals.',
 'fields': {'total': T('Total, e.g. 1.200 Profis'), 'part': T('Highlighted group, e.g. 70 > 1 Mio. €'), 'part2': T('Smaller group (optional), e.g. 20 > 2 Mio. €'), 'title': T('Title (≤ 30 chars)')},
 'sample': {'total': '1.200 Radprofis', 'part': '70 über 1 Mio. €', 'part2': '20 über 2 Mio. €', 'title': 'Wer im Radsport Millionen verdient'},
 'use': 'How many out of how many: a few of many earn/make it/win ("of 1,200 pros, 20 earn over 2 million"), rarity, odds, shares of a group of people.',
 'min': 2.4, 'max': 4.2,
 'moment': M('YXjac3oXIfQ', 4.0, 11.2, '€500,000!?!?', 'Von diesen 1200 Profis verdienen ca. 60 bis 70 über eine Mille und 20 verdienen über 2 Millionen.')},

{'slug': 'energy-reserve', 'kind': 'mindset', 'type': 'cutaway', 'name': 'Energy reserve',
 'concept': 'A battery that refuses to die. A large premium battery icon (rounded, line + fill) drains fast to "0 %" with the fill turning muted, a short stall, then a hidden reserve cell below the zero line glows up in accent and the readout rolls up to "+20 %": the "you have more left than you think" beat. Label line under it. Physical, satisfying, minimal; no lightning bolts.',
 'fields': {'reserve': T('Reserve, e.g. 20 %'), 'label': T('Label (≤ 36 chars)')},
 'sample': {'reserve': '20 %', 'label': 'Wenn du glaubst, es geht nicht mehr'},
 'use': 'Hidden reserves, pushing past the limit, "when you think you have nothing left, there is still 20 percent", energy, recovery, running on empty.',
 'min': 2.0, 'max': 3.6,
 'moment': M('AqOiYmGRQvk', 54.3, 57.4, 'Kevin Trapp on the 6-1 loss at Camp Nou', 'Wenn du glaubst, es geht nicht mehr, gehen immer noch 20 Prozent.')},

{'slug': 'comfort-zone', 'kind': 'mindset', 'type': 'cutaway', 'name': 'Comfort zone vs potential',
 'concept': 'Two concentric zones: a tiny solid circle in the centre labelled KOMFORTZONE where a small marker sits, and a huge thin accent ring far outside labelled POTENZIAL, with faint unexplored rings between. The camera starts tight on the small circle (it looks big), then pulls back to reveal how far away the potential ring is; the marker pushes outward to the edge and the space it crossed lights up. Simple, profound, Apple-keynote calm.',
 'fields': {'inner': T('Inner zone (≤ 14)'), 'outer': T('Outer ring (≤ 14)'), 'line': T('Line under it (optional)')},
 'sample': {'inner': 'Komfortzone', 'outer': 'Potenzial', 'line': 'Finde heraus, wo die Kante ist'},
 'use': 'Leaving the comfort zone, unused potential, going to the edge, growth by doing what feels uncomfortable.',
 'min': 2.2, 'max': 4.0,
 'moment': M('nWLXFxEPTKA', 3.0, 12.0, 'Harvard Doc Shares How To Unlock Your Potential', 'If your potential is way out here, we normally live in this little tiny area in the middle, in the comfort zone.')},

{'slug': 'valuation-bubble', 'kind': 'business', 'type': 'cutaway', 'name': 'Valuation bubble',
 'concept': 'Hot air, priced. A thin-walled glossy-but-flat bubble (no glassmorphism: a crisp ring with a single highlight arc) inflates in steps while a valuation readout inside rolls up absurdly (10 Mio. → 100 Mio. → 1 Mrd. €), wobbling slightly more each step; at the peak a tiny pin-prick, it pops into a few clean line fragments and the number drops to a small real value ("Umsatz: 2 Mio. €") or a word ("HEISSE LUFT"). Witty, sharp, business-press feel.',
 'fields': {'values': T('Values while it grows, e.g. 10 Mio. | 100 Mio. | 1 Mrd. €'), 'after': T('After the pop, e.g. HEISSE LUFT'), 'label': T('Label (optional)')},
 'sample': {'values': '50 Mio. | 400 Mio. | 1 Mrd. €', 'after': 'HEISSE LUFT', 'label': 'Bewertung'},
 'use': 'Overvaluation, startup hype, a bubble, hot air, a deal or company worth far less than claimed, "fake it till you make it".',
 'min': 2.2, 'max': 3.8,
 'moment': M('l28AA2AEQIY', 11.0, 16.4, 'Targeting an exit: The biggest red flag?', 'Weil da an so vielen Stellen heiße Luft verkauft wird zu irgendwie absurden Bewertungen.')},

{'slug': 'depth-chart', 'kind': 'sport', 'type': 'cutaway', 'name': 'Depth chart (Who is No. 1?)',
 'concept': 'Competition for one spot. A position label at the top (TOR, QUARTERBACK, STARTING XI) and 2-4 name plates stacked as a depth chart (1, 2, 3), each a crisp bar with the name in style.cond. They shuffle order in quick springy swaps as the speaker names them, then settle; the speaker\'s plate gets the accent ring, and a big "Nr. 1?" or the final order lands. Optional small image of each (person cut-outs) in the plates, with a strong type-only fallback.',
 'fields': {'position': T('Position (≤ 16)'), 'names': L('Names in the final order (2-4)', 4), 'highlight': T('Name to highlight'), 'question': T('Big line (optional), e.g. Nr. 1?')},
 'sample': {'position': 'TOR · PARIS SG', 'names': ['AREOLA', 'BUFFON', 'TRAPP'], 'highlight': 'TRAPP', 'question': 'Wer ist die Nummer 1?'},
 'use': 'Fighting for a place: several players for one position, a new star signed for your spot, the coach naming his options, "ich habe Areola, Buffon und dich".',
 'min': 2.2, 'max': 4.0,
 'moment': M('tFiQeJbkP5c', 36.8, 43.2, 'When TUCHEL brought Gigi BUFFON to PARIS', 'Thomas Tuchel hat gesagt: Kev, ich habe Areola hier, ich habe Gigi Buffon und ich habe dich.')},

{'slug': 'two-leg-tie', 'kind': 'sport', 'type': 'cutaway', 'name': 'Two-leg tie (aggregate)',
 'concept': 'A knockout tie over two matches. Two stacked result rows (HINSPIEL, RÜCKSPIEL), team names once at the top, each score flipping in; then a third row GESAMT adds them up with rolling digits, and the side that goes through gets the accent bar (or the shock is marked: the leader\'s lead is crossed out). Broadcast Champions-League graphic quality, tabular, one accent.',
 'fields': {'home': T('Team A'), 'away': T('Team B'), 'leg1': T('1st leg score A:B, e.g. 4:0'), 'leg2': T('2nd leg score A:B, e.g. 1:6'), 'through': S('Goes through', ['home', 'away']), 'label': T('Label, e.g. CL-ACHTELFINALE 2017')},
 'sample': {'home': 'PARIS', 'away': 'BARCELONA', 'leg1': '4:0', 'leg2': '1:6', 'through': 'away', 'label': 'CL-ACHTELFINALE 2017'},
 'use': 'A two-leg knockout: first leg and second leg, a lead thrown away (Remontada), going through on aggregate.',
 'min': 2.4, 'max': 4.0,
 'moment': M('AqOiYmGRQvk', 2.2, 6.0, 'Kevin Trapp on the 6-1 loss at Camp Nou', 'Ihr habt die 4:0 abgezogen im Hinspiel. Das Rückspiel habt ihr 1:6 verloren.')},

{'slug': 'acronym', 'kind': 'mindset', 'type': 'cutaway', 'name': 'Acronym principle',
 'concept': 'A personal principle as an acronym. Big stacked initials (e.g. A A A) in style.display slam in one by one, then each initial unrolls sideways into its full word (the rest of the word slides out of the letter like a tape measure), stacked as a crisp list; the initials stay accent, the rest ink. Optional title above ("Prinzip AAA"). Tight, typographic, memorable.',
 'fields': {'words': L('Words (2-4), each starting with the acronym letter', 4), 'title': T('Title (optional)')},
 'sample': {'words': ['Akzeptieren', 'Analysieren', 'Anpassen'], 'title': 'Prinzip AAA'},
 'use': 'A principle, method or rule with initials or a 2-4 word formula: "mein Prinzip AAA: akzeptieren, analysieren, anpassen".',
 'min': 2.2, 'max': 4.0,
 'moment': M('ik6ZzxtJdrk', 8.1, 13.5, 'HOW to learn from your mistakes', 'Mit meinem Prinzip AAA, also akzeptieren, analysieren und anpassen.')},

{'slug': 'almost-zero', 'kind': 'mindset', 'type': 'cutaway', 'name': '99 % = 0 %',
 'concept': 'Almost doesn\'t count. A thick progress bar fills fast to 99 % with the counter rolling, stalls a hair short of the end (tension: a tiny jitter-free creep), then the whole bar snaps empty and the counter drops to 0 %; the equation lands in big type "99 % = 0 %" with the equals sign in accent. Hard, cold, punchy timing. The finish line tick at 100 % stays visible the whole time.',
 'fields': {'from': T('Almost, e.g. 99 %'), 'to': T('Counts as, e.g. 0 %'), 'line': T('Line under it (optional)')},
 'sample': {'from': '99 %', 'to': '0 %', 'line': 'Fast geschafft interessiert keinen'},
 'use': '"Almost" doesn\'t count: nobody cares what you nearly achieved, second place is first loser, finishing matters, all or nothing.',
 'min': 2.0, 'max': 3.4,
 'moment': M('splfXTTnxQM', 0.0, 4.9, 'Nobody cares what you ALMOST achieved', 'Es interessiert keinen, was du fast geschafft hast. 99 % gleich 0 %.')},

{'slug': 'money-flow', 'kind': 'business', 'type': 'cutaway', 'name': 'Follow the money',
 'concept': 'Where the money really comes from. 2-4 nodes (name plates in style.cond, optional logo images) connected left-to-right or top-to-bottom by thick flowing ribbons (Sankey-style, width = amount) whose fill travels along them like liquid, with amount labels riding the flow ("1 Mrd. €" → "120 Mio. €"). The source node gets the accent at the end. Bloomberg/FT-graphics quality, crisp, no clip-art.',
 'fields': {'nodes': L('Stops in order (2-4), e.g. Saudi-Arabien', 4), 'amounts': L('Amount on each link (one fewer than stops)', 3), 'title': T('Title (optional)')},
 'sample': {'nodes': ['Saudi-Arabien', 'DAZN (TV-Vertrag)', 'Klub-WM'], 'amounts': ['1 Mrd. €', '120 Mio. € Prämie'], 'title': 'Woher das Geld kommt'},
 'use': 'Follow the money: who pays whom (TV rights, sponsors, investors, prize money), a chain of money from source to club or athlete.',
 'min': 2.4, 'max': 4.2,
 'moment': M('8rq6TfjyRR8', 12.4, 19.0, 'Klub-WM vs. Champions League', 'Eigentlich kommt das ganze Geld von den Saudis, weil die über den TV-Vertrag mit DAZN eine Milliarde investiert haben.')},

# ---------------- adapted from HyperFrames blocks (Apache-2.0) ----------------
{'slug': 'hate-comments', 'kind': 'mindset', 'type': 'cutaway', 'name': 'Hate comments',
 'concept': 'What the critics said. 3-5 unbranded social comment cards (avatar circle with an initial, handle, comment text, a muted like count) and/or letter cards stack in with slight rotation and overlap, fast like a wave of messages piling up, the key line scaled up front. At the end they get swept aside or crossed out by a single accent stroke and an optional answer line lands ("8 Jahre später: Olympiagold"). Real, uncomfortable, then defiant. No real platform logos.',
 'fields': {'comments': L('Comments (2-5, ≤ 60 chars each)', 5), 'answer': T('Answer line at the end (optional)')},
 'sample': {'comments': ['Verschwendung von Steuergeld', 'Du wirst es nie schaffen', 'Hör endlich auf', 'Peinlich für Österreich'], 'answer': ''},
 'use': 'Hate, criticism, insults, threatening letters, "everyone was against me", haters and doubters the athlete proved wrong.',
 'min': 2.2, 'max': 4.0, 'port': HF + 'x-post/x-post.html',
 'moment': M('C4iqNa8xeC4', 19.2, 25.8, '"You’re a waste of taxpayer money". 8 years later…', 'Ich habe Drohbriefe, Hassbriefe bekommen, dass ich nur eine Verschwendung des österreichischen Steuergelds bin.')},

{'slug': 'press-headlines', 'kind': 'text', 'type': 'cutaway', 'name': 'Press headlines',
 'concept': 'The media verdict. A newspaper sports page (generic masthead like "SPORT", no real newspaper brands) slams in; the main headline lands with a weighty scale-down slam and a tiny 2-3 frame deterministic shake, then 1-2 smaller headlines stack beside it. One word of the main headline gets an accent highlight or a hand-drawn underline. Bold tabloid energy rendered with premium type (style.cond for the headline).',
 'fields': {'headline': T('Main headline (≤ 34 chars)'), 'more': L('Smaller headlines (0-2)', 2), 'mark': T('Word to highlight (optional)'), 'paper': T('Masthead (generic), e.g. SPORT')},
 'sample': {'headline': 'Der schwarze Fleck', 'more': ['Friedrich patzt beim 4:2', 'Kritik nach WM-Auftakt'], 'mark': 'schwarze', 'paper': 'SPORT'},
 'use': 'What the press wrote: harsh criticism, tabloid headlines, a media storm, "es wurde unfassbar viel geschrieben", being the story in the papers.',
 'min': 2.0, 'max': 3.8, 'port': HF + 'headline-slam',
 'moment': M('RMXlkkEzb5s', 6.1, 13.8, 'Arne Friedrich on the 2006 World Cup', 'Das ist halt nicht schön, was du dann da so liest, dass du eigentlich der einzige schwarze Fleck in der Truppe bist.')},

{'slug': 'win-probability', 'kind': 'sport', 'type': 'cutaway', 'name': 'Win probability comeback',
 'concept': 'The impossible comeback as a live win-probability chart. A line runs left to right through the game (quarters on the x-axis, 0-100 % on the y-axis), dropping toward almost zero as the score label reads "28:3"; the background darkens in lockstep with the drop (from the HyperFrames decline-chart). At the bottom a dot marks the low point ("< 1 %"), then the line turns and climbs all the way to 100 % in accent, the score label rolls to the final ("34:28 n.V.") and the line ends in a bright dot. Sports-analytics broadcast quality.',
 'fields': {'team': T('Team (≤ 14)'), 'score': T('Score at the low point, e.g. 3:28'), 'final': T('Final score, e.g. 34:28 n.V.'), 'low': T('Lowest chance, e.g. < 1 %'), 'label': T('Label, e.g. SUPER BOWL LI')},
 'sample': {'team': 'PATRIOTS', 'score': '3:28', 'final': '34:28 n.V.', 'low': '< 1 %', 'label': 'SUPER BOWL LI · 2017'},
 'use': 'An impossible comeback in a game: far behind (28:3), almost no chance left, then turned around and won.',
 'min': 2.6, 'max': 4.2, 'port': HF + 'decline-chart',
 'moment': M('27Rec2ykhRs', 50.3, 58.7, 'He won the Super Bowl 2X with TOM BRADY', 'Dann war es halt 28 zu 3. Wahrscheinlich die biggest Comeback-Story im Super Bowl ever.')},

{'slug': 'talent-flow', 'kind': 'field', 'type': 'cutaway', 'name': 'Talent flow map',
 'concept': 'A map of where people go. A calm, flat world or region map (Natural Earth countries via d3-geo, see the contract) fitted to the countries involved; the origin country fills accent, then 1-4 arcs draw from it to destination countries (each destination fills lighter as its arc lands, a city/country label pops), with small travelling dots along the arcs. Optional title. Clean data-map style like the HyperFrames us-map-flow and world-map blocks: thin borders, muted land, one accent.',
 'fields': {'from': T('From country (English name as in Natural Earth, e.g. United States of America)'), 'to': L('To countries (1-4, English names)', 4), 'labels': L('Labels to show (German), same order as To', 4), 'title': T('Title (optional)')},
 'sample': {'from': 'United States of America', 'to': ['Germany', 'Spain', 'Italy'], 'labels': ['Deutschland', 'Spanien', 'Italien'], 'title': 'Rollstuhlbasketball: Profis gehen nach Europa'},
 'use': 'Players or talent moving between countries, playing abroad, leagues attracting players from overseas, markets or fans in several countries.',
 'min': 2.4, 'max': 4.2, 'port': HF + 'us-map-flow/us-map-flow.html (and ' + HF + 'world-map/world-map.html)',
 'moment': M('ACIVQyeiuQ0', 21.1, 28.9, 'ES GIBT KEINE ROLLSTUHL NBA?', 'Deswegen kommen die meisten Top-Leute aus den USA nach Europa, nach Deutschland, nach Spanien, Italien.')},

{'slug': 'then-now', 'kind': 'mindset', 'type': 'cutaway', 'name': 'Then and now',
 'concept': 'Two moments years apart. Two full-height panels: THEN (year, place, a low point in muted tones) and NOW (year, place, the result in accent). A persistent vertical divider wipes NOW over THEN (from the HyperFrames before-after wipe), the year counter rolls between them in the middle ("2016" → "2024"), and the gap ("8 JAHRE SPÄTER") is printed on the divider. Each panel can take a photo (cover-cropped, slightly darkened) with a strong type-only fallback.',
 'fields': {'thenYear': T('Then: year'), 'thenText': T('Then: line (≤ 28)'), 'nowYear': T('Now: year'), 'nowText': T('Now: line (≤ 28)'), 'gap': T('Gap label, e.g. 8 Jahre später'), 'thenImg': {'type': 'image', 'label': 'Then: photo (optional)', 'kind': 'photo'}, 'nowImg': {'type': 'image', 'label': 'Now: photo (optional)', 'kind': 'photo'}},
 'sample': {'thenYear': '2016', 'thenText': 'Rio: „Verschwendung von Steuergeld“', 'nowYear': '2024', 'nowText': 'Paris: Olympiagold', 'gap': '8 Jahre später', 'thenImg': {'q': 'Olympische Spiele Rio 2016 Segeln', 'kind': 'photo'}, 'nowImg': {'q': 'Olympische Spiele Paris 2024 Segeln Marseille', 'kind': 'photo'}},
 'use': 'Then vs now, years later, a low point and the payoff: "8 Jahre später Olympiagold", before and after a change.',
 'min': 2.4, 'max': 4.0, 'port': HF + 'before-after-wipe (and ' + HF + 'comparison-split)',
 'moment': M('x0xaQO835S4', 13.2, 18.1, '8 years later: Olympic gold', 'Den habe ich mir aufgehängt und habe mir dann ein paar Jahre später gedacht: dir habe ich es gezeigt.')},

{'slug': 'cross-out', 'kind': 'mindset', 'type': 'cutaway', 'name': 'Cross it out',
 'concept': 'Focus by elimination. A list or grid of items (e.g. 25 small numbered lines, or 3-6 written items) appears; then a hand-drawn strike line draws through the ones that don\'t matter, one after another in quick rhythm (from the HyperFrames strikethrough-replace block), dimming them, until only the few that matter stay lit in accent and slide together, with a count ("25 → 5"). Calm, decisive, editorial.',
 'fields': {'keep': L('Items that stay (1-5)', 5), 'drop': L('Items that get crossed out (optional; else numbered placeholders)', 8), 'count': T('Count line, e.g. 25 → 5')},
 'sample': {'keep': ['Familie', 'Gesundheit', 'Sport', 'Freunde', 'Lernen'], 'drop': [], 'count': '25 → 5'},
 'use': 'Priorities and focus: cutting things out, saying no, a long list reduced to the few that matter, ignoring the rest (Buffett\'s 25/5 rule).',
 'min': 2.4, 'max': 4.2, 'port': HF + 'strikethrough-replace',
 'moment': M('_18c2u-vlr0', 4.5, 22.7, 'How a 3x Ironman World Champion and the Most Successful Investor of All Time Set Priorities', 'Schreib dir 25 Dinge auf, die dir am wichtigsten sind. Finde die 5, die absolute Priorität sind. Dann musst du aktiv daran gehen, die anderen 20 zu ignorieren.')},

{'slug': 'corner-pick', 'kind': 'field', 'type': 'cutaway', 'name': 'Pick a corner',
 'concept': 'The decision before the kick. A clean goal frame (posts, crossbar, a light net grid, drawn in code) with three zones LINKS / MITTE / RECHTS; a slot-machine ticker in style.cond rolls through the options fast, slows with tension, and locks on the chosen side with an accent flash (from the HyperFrames ticker-takeover block); that zone of the goal lights up and a ball marker settles into the corner. Tense, simple, broadcast.',
 'fields': {'options': L('Options (2-3), e.g. LINKS, MITTE, RECHTS', 3), 'pick': T('Chosen option'), 'label': T('Label (optional)')},
 'sample': {'options': ['LINKS', 'MITTE', 'RECHTS'], 'pick': 'RECHTS', 'label': 'Entscheide dich'},
 'use': 'A penalty or shot decision ("ich schieße rechts"), choosing one option under pressure, committing to a side.',
 'min': 2.0, 'max': 3.6, 'port': HF + 'ticker-takeover',
 'moment': M('LfE6sX3k9zc', 64.7, 71.0, 'That was MAXIMUM pressure', 'Entscheide dich für ein Eck, fange nicht an zu gambeln. Da habe ich dann gesagt: okay, ich schieße rechts.')},

{'slug': 'breaking-ticker', 'kind': 'business', 'type': 'cutaway', 'name': 'Breaking news ticker',
 'concept': 'Transfer news as it breaks. A premium broadcast news package (from the HyperFrames news-ticker block): an accent EILMELDUNG / GERÜCHT label block snaps in, the headline ribbon wipes across in style.cond, and a thin crawl underneath scrolls 2-3 short lines; optionally the label flips from GERÜCHT to OFFIZIELL with a stamp-like beat. Laid out large for vertical video (not a tiny lower third). No real channel brands.',
 'fields': {'label': T('Label, e.g. GERÜCHT'), 'headline': T('Headline (≤ 40 chars)'), 'crawl': L('Crawl lines (1-3)', 3), 'confirm': T('Label it flips to (optional), e.g. OFFIZIELL')},
 'sample': {'label': 'GERÜCHT', 'headline': 'Buffon wechselt nach Paris', 'crawl': ['PSG holt Weltmeister-Torwart', 'Konkurrenz für Trapp und Areola'], 'confirm': 'OFFIZIELL'},
 'use': 'News breaking: a transfer rumour or announcement, "offiziell bestätigt hat es niemand", a signing, a sacking, headlines in real time.',
 'min': 2.2, 'max': 4.0, 'port': HF + 'news-ticker',
 'moment': M('tFiQeJbkP5c', 2.7, 11.3, 'When TUCHEL brought Gigi BUFFON to PARIS', 'Wir hatten Buffon, der auch noch geholt wurde. Ich habe es vorher schon halb mitbekommen. Offiziell bestätigt hat es niemand.')},

{'slug': 'freeze-frame', 'kind': 'text', 'type': 'cutaway', 'name': 'Freeze frame',
 'concept': 'Stop the moment. A still from the clip itself (a `times` field, ctx.assets.still) is frozen with a camera-flash beat, then dressed like a scrapbook page (from the HyperFrames freeze-frame-dressing block): it tilts slightly onto a paper card, two strips of tape land on its corners, and a big handwritten-feel label (style.display, not a script font) is stamped next to it ("MIT 12"), with a small caption line. Personal, warm, still premium.',
 'fields': {'shot': {'type': 'times', 'label': 'Frame to freeze (second in the clip)'}, 'label': T('Big label (≤ 12)'), 'caption': T('Caption (optional)')},
 'sample': {'shot': [14.0], 'label': 'MIT 12', 'caption': 'Der Traum vom Betzenberg'},
 'use': 'Stopping on a personal moment: "how old were you then? 12 or 13", a childhood dream, the moment it all started, a memory.',
 'min': 2.0, 'max': 3.6, 'port': HF + 'freeze-frame-dressing',
 'moment': M('6dZTVam7qZA', 12.2, 16.0, 'How Kevin TRAPP made it to Kaiserslautern', 'Ich möchte irgendwann da unten auf dem Platz stehen. Wie alt warst du da? 12 oder 13.')},

{'slug': 'reach-counter', 'kind': 'business', 'type': 'cutaway', 'name': 'Reach counter',
 'concept': 'Audience reach as a rolling number. A big number wheel in style.cond (each digit on its own reel, from the HyperFrames number-wheel block) rolls up through the orders of magnitude ("Tausende" → "Hunderttausende" → "Millionen"), with the unit word swapping in sync and a thin ring of small person dots expanding outward behind it at each jump. Ends on the big figure with a label. Makes an athlete\'s reach and marketing value tangible.',
 'fields': {'steps': L('Steps (1-3), e.g. 1.000 | 100.000 | 1.000.000', 3), 'unit': T('Unit word, e.g. Menschen'), 'label': T('Label (optional)')},
 'sample': {'steps': ['1.000', '100.000', '1.000.000+'], 'unit': 'Menschen', 'label': 'auf seine Reise mitgenommen'},
 'use': 'Reach and audience: followers, viewers, fans, people inspired ("hat Millionen Menschen mitgenommen"), an athlete\'s media value.',
 'min': 2.2, 'max': 3.8, 'port': HF + 'number-wheel (and ' + HF + 'count-up)',
 'moment': M('hajV_X-7DN4', 14.9, 18.1, 'Jan Frodeno on Arda Saatçi', 'Tausende, Hunderttausende, hat Millionen Menschen auf seine Reise mitgenommen.')},
]

for b in B:
    b['status'] = 'review'
    b.setdefault('inspiration', [])
assert len(B) == 25, len(B)
assert len([b for b in B if b.get('port')]) == 10
p = 'library/briefs.json'
have = json.load(open(p))
slugs = {x['slug'] for x in have}
new = [b for b in B if b['slug'] not in slugs]
json.dump(have + new, open(p, 'w'), ensure_ascii=False, indent=1)
print(f'added {len(new)} briefs; {len(have) + len(new)} in total')
