# Sound effects (Ben's BTA Editor)

325 sounds (2026-10-25). Three free sources, all allowed in commercial videos (TikTok, YouTube, ads) without attribution:
- **Mixkit** (mixkit.co), Mixkit Sound Effects Free License: free for commercial and personal projects; the files may not be redistributed on their own.
- **Freesound** (freesound.org), only sounds under **CC0** (public domain dedication): no conditions at all. Taken from Freesound's 128 kbps previews.
- **earshot** (github.com/Leonxlnx/earshot, MIT, 124 sounds `es-*`): made in code (physical synthesis, no recordings), rendered
  from its bank by `tools/sfxlib.py import`; a "take" is the same sound rendered on another seed.

Recordings: leading silence trimmed, cut to their role's length, 5 ms fade in, 60 ms fade out, levelled to -20 LUFS, peak ≤ -1 dBFS,
48 kHz stereo WAV. earshot sounds: levelled to their role's loudness. Every sound passes earshot's audit (`tools/sfxlib.py repair`:
cut tails faded out, broken ones dropped) and sounds like its role to earshot's ears (`tools/sfxlib.py listen`, listen.json).
sounds.json: role, tone, peak (where it hits, s), gain (mix level), loud (its loudest 50 ms, LUFS scale). Which role for what: GUIDE.md.

| File | Role | Tone | Source | Title |
|---|---|---|---|---|
| boom-1.wav | boom | dark | Freesound 157245 by Snapper4298 (CC0) | boom.wav |
| boom-2.wav | boom | dark | Mixkit 2299 | Short bass hit |
| boom-5.wav | boom | dark | Freesound 59539 by uzerx (CC0) | sub bass 3 secondsssss.wav |
| boom-6.wav | boom | dark | Freesound 60814 by uzerx (CC0) | BD0075 huge bass.wav |
| boom-7.wav | boom | dark | Freesound 263892 by JarredGibb (CC0) | Sub Rush 1 |
| es-boom-1.wav | boom | dark | earshot cut_hit/sub (MIT, made in code) | cut hit sub |
| es-boom-2.wav | boom | dark | earshot cut_hit/rumble (MIT, made in code) | cut hit rumble |
| es-boom-3.wav | boom | dark | earshot pro_sub_drop/quick (MIT, made in code) | pro sub drop quick |
| es-boom-4.wav | boom | dark | earshot sub_drop/punch (MIT, made in code) | sub drop punch |
| es-boom-5.wav | boom | dark | earshot impact/deep (MIT, made in code) | impact deep |
| bounce-1.wav | bounce | neutral | Mixkit 2083 | Hitting the ball on the ground |
| bounce-2.wav | bounce | neutral | Mixkit 2085 | Basketball ball bouncing |
| bounce-3.wav | bounce | neutral | Freesound 319785 by zmobie (CC0) | Basketball 3 |
| bounce-4.wav | bounce | neutral | Mixkit 2077 | Ball bouncing in the ground |
| bounce-5.wav | bounce | neutral | Mixkit 2082 | Sports ball hit |
| bounce-6.wav | bounce | neutral | Freesound 519649 by BOAAY (CC0) | basket ball bounce.wav |
| buzzer-1.wav | buzzer | punchy | Freesound 54047 by guitarguy1985 (CC0) | buzzer.wav |
| buzzer-2.wav | buzzer | punchy | Freesound 164089 by hypocore (CC0) | buzzer2.wav |
| buzzer-3.wav | buzzer | punchy | Freesound 541501 by scott0642 (CC0) | Long Buzzer.mp3 |
| buzzer-4.wav | buzzer | neutral | Mixkit 2963 | Short buzzer sound |
| buzzer-5.wav | buzzer | punchy | Freesound 410725 by talljosh (CC0) | loud-buzzer.ogg |
| buzzer-6.wav | buzzer | punchy | Freesound 828060 by rabeladdie (CC0) | Buzzer Sound |
| chime.wav | chime | soft | Mixkit 600 | Achievement bell |
| chime-2.wav | chime | soft | Freesound 333629 by jgreer (CC0) | Chime sound |
| chime-3.wav | chime | soft | Freesound 164088 by hypocore (CC0) | chime.wav |
| chime-4.wav | chime | soft | Freesound 538147 by Fupicat (CC0) | Correct Bell |
| chime-5.wav | chime | soft | Mixkit 3109 | Relaxing bell chime |
| chime-6.wav | chime | neutral | Mixkit 600 | Achievement bell |
| es-chime-1.wav | chime | neutral | earshot mallet/glock (MIT, made in code) | mallet glock |
| es-chime-2.wav | chime | soft | earshot mallet/celesta (MIT, made in code) | mallet celesta |
| es-chime-3.wav | chime | soft | earshot mallet/marimba (MIT, made in code) | mallet marimba |
| es-chime-4.wav | chime | neutral | earshot mallet/flourish (MIT, made in code) | mallet flourish |
| es-chime-5.wav | chime | neutral | earshot mallet/up4 (MIT, made in code) | mallet up4 |
| es-chime-6.wav | chime | soft | earshot pluck/kalimba (MIT, made in code) | pluck kalimba |
| es-chime-7.wav | chime | soft | earshot pro_shimmer/m1 (MIT, made in code) | pro shimmer m1 |
| es-chime-8.wav | chime | soft | earshot shimmer/m2 (MIT, made in code) | shimmer m2 |
| click.wav | click | neutral | Mixkit 2568 | Cool interface click tone |
| click-2.wav | click | punchy | Freesound 171697 by NenadSimic (CC0) | Menu Selection Click |
| click-4.wav | click | neutral | Freesound 467951 by benzix2 (CC0) | UI Button Click |
| click-5.wav | click | punchy | Freesound 128919 by ecfike (CC0) | Click 2.wav |
| click-6.wav | click | neutral | Freesound 714568 by LilMati (CC0) | Like Button Click - Thumbs Up Feedback SFX |
| click-7.wav | click | neutral | Freesound 623990 by eqylizer (CC0) | Button Hover Click |
| click-8.wav | click | neutral | Freesound 333430 by brandondelehoy (CC0) | UI Series: A basic click |
| click-9.wav | click | soft | Mixkit 1109 | Select click |
| es-click-1.wav | click | soft | earshot pro_click/soft (MIT, made in code) | pro click soft |
| es-click-2.wav | click | neutral | earshot pro_click/mouse (MIT, made in code) | pro click mouse |
| es-click-3.wav | click | soft | earshot click/soft (MIT, made in code) | click soft |
| es-click-4.wav | click | neutral | earshot click/double (MIT, made in code) | click double |
| es-click-5.wav | click | neutral | earshot toggle/on (MIT, made in code) | toggle on |
| es-click-6.wav | click | neutral | earshot toggle/off (MIT, made in code) | toggle off |
| es-click-7.wav | click | neutral | earshot fit/click/floss_lid (MIT, made in code) | fit click floss lid |
| es-click-8.wav | click | punchy | earshot fit/snap/switch_flip (MIT, made in code) | fit snap switch flip |
| es-click-9.wav | click | soft | earshot tap/finger (MIT, made in code) | tap finger |
| click-soft.wav | click-soft | soft | Mixkit 1125 | Typewriter soft click |
| click-soft-2.wav | click-soft | soft | Mixkit 1125 | Typewriter soft click |
| click-soft-3.wav | click-soft | soft | Freesound 528561 by Jummit (CC0) | Soft UI Button Click |
| click-soft-4.wav | click-soft | neutral | Mixkit 1119 | Hard typewriter click |
| click-soft-5.wav | click-soft | soft | Mixkit 1362 | Typewriter hit |
| click-soft-6.wav | click-soft | neutral | Mixkit 2533 | Single key type |
| click-soft-8.wav | click-soft | neutral | Freesound 194799 by jim-ph (CC0) | keyboard5.wav |
| es-click-soft-1.wav | click-soft | soft | earshot typing_key/thock (MIT, made in code) | typing key thock |
| es-click-soft-2.wav | click-soft | neutral | earshot typing_key/crisp (MIT, made in code) | typing key crisp |
| es-click-soft-3.wav | click-soft | soft | earshot typing_key/deep (MIT, made in code) | typing key deep |
| es-click-soft-4.wav | click-soft | neutral | earshot pro_typing_key/tick (MIT, made in code) | pro typing key tick |
| es-click-soft-5.wav | click-soft | soft | earshot fit/key/thock (MIT, made in code) | fit key thock |
| es-click-soft-6.wav | click-soft | neutral | earshot fit/key/medium (MIT, made in code) | fit key medium |
| coins.wav | coins | neutral | Mixkit 1993 | Clinking coins |
| coins-2.wav | coins | neutral | Freesound 209578 by Zott820 (CC0) | Cash Register Purchase |
| coins-3.wav | coins | punchy | Freesound 146723 by Leszek_Szary (CC0) | coin object |
| coins-4.wav | coins | neutral | Freesound 443334 by rolandseer (CC0) | MONEY_001.wav |
| coins-5.wav | coins | neutral | Freesound 58919 by electrosnail (CC0) | coin-up.aif |
| coins-6.wav | coins | soft | Freesound 248143 by dpren (CC0) | Coin Flip Shimmer |
| coins-7.wav | coins | neutral | Freesound 324760 by PetervH (CC0) | coin drop on concrete |
| crowd-1.wav | crowd | neutral | Freesound 267249 by BerlinGameScene (CC0) | BerlinGameScene.com Crowd Cheer 1 |
| crowd-2.wav | crowd | neutral | Freesound 410868 by NobodyYouKnowOf (CC0) | crowd_cheering_and_clapping.wav |
| crowd-3.wav | crowd | neutral | Mixkit 459 | Male crowd cheering short |
| crowd-4.wav | crowd | neutral | Freesound 752709 by Nox_Sound (CC0) | Voice_Crowd_Small_Expression_Applause_Cheer_Stereo |
| crowd-5.wav | crowd | neutral | Freesound 618203 by yukon456 (CC0) | cheer_1.wav |
| ding.wav | ding | neutral | Mixkit 2870 | Correct answer tone |
| ding-2.wav | ding | neutral | Freesound 335908 by LittleRainySeasons (CC0) | Correct.mp3 |
| ding-3.wav | ding | neutral | Freesound 476178 by unadamlar (CC0) | Correct Choice |
| ding-4.wav | ding | neutral | Freesound 611113 by 5ro4 (CC0) | bell ding 1.wav |
| ding-5.wav | ding | neutral | Freesound 96132 by BMacZero (CC0) | Bing1.wav |
| ding-6.wav | ding | punchy | Freesound 376807 by chennes (CC0) | Ding.wav |
| ding-7.wav | ding | soft | Freesound 415762 by TheBuilder15 (CC0) | Notification Correct |
| ding-8.wav | ding | soft | Freesound 241288 by D.S.G. (CC0) | Ding 1 |
| es-ding-1.wav | ding | soft | earshot notify/mid_tine (MIT, made in code) | notify mid tine |
| es-ding-2.wav | ding | soft | earshot notify/mid_wood (MIT, made in code) | notify mid wood |
| es-ding-3.wav | ding | neutral | earshot pro_notify/ding_1822 (MIT, made in code) | pro notify ding 1822 |
| es-ding-4.wav | ding | neutral | earshot pro_notify/ding_2045 (MIT, made in code) | pro notify ding 2045 |
| es-ding-5.wav | ding | neutral | earshot pro_notify/ding_2296 (MIT, made in code) | pro notify ding 2296 |
| es-ding-6.wav | ding | neutral | earshot notify/m1 (MIT, made in code) | notify m1 |
| es-ding-7.wav | ding | soft | earshot notify/m2 (MIT, made in code) | notify m2 |
| es-glitch-1.wav | glitch | punchy | earshot glitch/burst (MIT, made in code) | glitch burst |
| es-glitch-2.wav | glitch | neutral | earshot glitch/mid (MIT, made in code) | glitch mid |
| es-glitch-3.wav | glitch | neutral | earshot glitch/chirp (MIT, made in code) | glitch chirp |
| es-glitch-4.wav | glitch | punchy | earshot glitch/hit (MIT, made in code) | glitch hit |
| es-glitch-5.wav | glitch | neutral | earshot pro_glitch/standard (MIT, made in code) | pro glitch standard |
| es-glitch-6.wav | glitch | neutral | earshot pro_glitch/sparse (MIT, made in code) | pro glitch sparse |
| glitch.wav | glitch | punchy | Mixkit 2595 | Small electric glitch |
| glitch-2.wav | glitch | punchy | Mixkit 1457 | Glitch static |
| glitch-3.wav | glitch | punchy | Mixkit 2594 | Electric buzz glitch |
| glitch-4.wav | glitch | punchy | Mixkit 2951 | Digital glitch break |
| glitch-6.wav | glitch | punchy | Mixkit 1021 | Cinematic glitch trailer |
| glitch-7.wav | glitch | punchy | Mixkit 1031 | Glitch short |
| heartbeat.wav | heartbeat | dark | Mixkit 490 | Human single heart beat |
| heartbeat-2.wav | heartbeat | dark | Freesound 22440 by Lunardrive (CC0) | Single Heartbeat Clean HQ_BeatSmith.wav |
| heartbeat-4.wav | heartbeat | dark | Freesound 88571 by cele_82 (CC0) | 74829__jobro__HeartbeatII.wav |
| heartbeat-5.wav | heartbeat | dark | Freesound 333483 by Jeffreys2 (CC0) | Heartbeat.wav |
| heartbeat-6.wav | heartbeat | dark | Freesound 390429 by morganpurkis (CC0) | Heartbeat V2.wav |
| heartbeat-7.wav | heartbeat | dark | Freesound 784658 by music_is_wiggly_air (CC0) | heartbeat sub kick - softer |
| es-impact-1.wav | impact | neutral | earshot pro_impact/air (MIT, made in code) | pro impact air |
| es-impact-2.wav | impact | punchy | earshot impact/punch (MIT, made in code) | impact punch |
| es-impact-3.wav | impact | punchy | earshot impact/classic (MIT, made in code) | impact classic |
| es-impact-4.wav | impact | neutral | earshot impact/metal (MIT, made in code) | impact metal |
| es-impact-5.wav | impact | neutral | earshot cut_hit/air (MIT, made in code) | cut hit air |
| impact.wav | impact | punchy | Mixkit 2150 | Impact of a blow |
| impact-2.wav | impact | punchy | Freesound 522091 by magnuswaker (CC0) | Pound of Flesh 1 |
| impact-3.wav | impact | punchy | Freesound 332056 by qubodup (CC0) | Fast Collision |
| impact-4.wav | impact | punchy | Mixkit 2980 | Factory metal hard hit |
| impact-5.wav | impact | dark | Mixkit 563 | Drum deep impact |
| impact-6.wav | impact | punchy | Freesound 104183 by Ekokubza123 (CC0) | punch.wav |
| impact-7.wav | impact | punchy | Freesound 348242 by newagesoup (CC0) | PUNCH-BOXING-03.wav |
| impact-8.wav | impact | punchy | Freesound 94778 by taylorsyoung@gmail.com (CC0) | Punch_1-2.wav |
| money-drop.wav | money-drop | punchy | Mixkit 1989 | Money bag drop |
| money-drop-2.wav | money-drop | punchy | Mixkit 1989 | Money bag drop |
| money-drop-3.wav | money-drop | neutral | Mixkit 3187 | Bag of coins touch |
| money-drop-5.wav | money-drop | neutral | Freesound 119906 by ftpalad (CC0) | Dropping Bag on Floor.aif |
| money-drop-6.wav | money-drop | neutral | Freesound 271241 by bertiehs (CC0) | briefcaseDroppingFloor.wav |
| money-drop-7.wav | money-drop | neutral | Freesound 547603 by KaysonArgyle (CC0) | Coin Splash |
| page.wav | page | neutral | Mixkit 1104 | Page turn single |
| page-2.wav | page | neutral | Freesound 397548 by LilMati (CC0) | Page Turn 01 |
| page-3.wav | page | punchy | Freesound 457767 by partheeban (CC0) | turnPage.mp3 |
| page-4.wav | page | neutral | Freesound 346835 by yatoimtop (CC0) | PageTurn.wav |
| page-5.wav | page | soft | Freesound 429724 by fellur (CC0) | book_page.wav |
| page-6.wav | page | neutral | Freesound 119127 by esperri (CC0) | Book Turn Page 2.wav |
| page-7.wav | page | neutral | Freesound 43670 by stijn (CC0) | Page4.wav |
| page-8.wav | page | neutral | Mixkit 1104 | Page turn single |
| page-9.wav | page | neutral | Freesound 188485 by ROFD (CC0) | flip page |
| paper.wav | paper | soft | Mixkit 1530 | Paper slide |
| paper-2.wav | paper | soft | Freesound 464302 by eyesonlegs (CC0) | PaperSlide.wav |
| paper-3.wav | paper | soft | Freesound 444431 by MTJohnson (CC0) | Sliding Envelope.wav |
| paper-4.wav | paper | soft | Freesound 352914 by Kingofgamers_cz (CC0) | Paper slide |
| paper-5.wav | paper | soft | Freesound 154403 by semccab (CC0) | paper slide.wav |
| paper-6.wav | paper | soft | Freesound 470189 by Atrius1 (CC0) | 55_Coger_Foto.wav (Sliding Paper) |
| paper-8.wav | paper | soft | Mixkit 2383 | Paper scroll in an office |
| paper-9.wav | paper | soft | Freesound 730078 by brokenmachinery (CC0) | paper-slide |
| es-pop-1.wav | pop | soft | earshot ui_pop/soft (MIT, made in code) | ui pop soft |
| es-pop-10.wav | pop | neutral | earshot ui_pop/step take 11 (MIT, made in code) | ui pop step |
| es-pop-2.wav | pop | neutral | earshot ui_pop/step (MIT, made in code) | ui pop step |
| es-pop-3.wav | pop | neutral | earshot ui_pop/boop (MIT, made in code) | ui pop boop |
| es-pop-4.wav | pop | neutral | earshot ui_pop/wide (MIT, made in code) | ui pop wide |
| es-pop-5.wav | pop | soft | earshot ui_pop/fall (MIT, made in code) | ui pop fall |
| es-pop-6.wav | pop | neutral | earshot pro_pop/boop (MIT, made in code) | pro pop boop |
| es-pop-7.wav | pop | punchy | earshot pro_pop/thup (MIT, made in code) | pro pop thup |
| es-pop-8.wav | pop | neutral | earshot pop/0 (MIT, made in code) | pop 0 |
| es-pop-9.wav | pop | neutral | earshot pop/3 (MIT, made in code) | pop 3 |
| pop.wav | pop | neutral | Mixkit 3005 | Explainer video pops whoosh light pop |
| pop-2.wav | pop | neutral | Freesound 202230 by deraj (CC0) | Pop sound |
| pop-3.wav | pop | neutral | Freesound 83237 by mlestn1 (CC0) | Pop.wav |
| pop-4.wav | pop | punchy | Mixkit 3005 | Explainer video pops whoosh light pop |
| pop-5.wav | pop | neutral | Freesound 849841 by JeffPearson (CC0) | ui-popup-sfx |
| pop-6.wav | pop | soft | Freesound 447910 by Breviceps (CC0) | Plop! |
| pop-7.wav | pop | neutral | Freesound 506546 by LilMati (CC0) | Pop 01 |
| pop-8.wav | pop | soft | Freesound 372182 by supersound23 (CC0) | pop.mp3 |
| pop-9.wav | pop | soft | Freesound 411462 by TheBuilder15 (CC0) | Bubble Pop |
| es-pop-dry-1.wav | pop-dry | neutral | earshot knock/plastic (MIT, made in code) | knock plastic |
| es-pop-dry-2.wav | pop-dry | punchy | earshot knock/snap (MIT, made in code) | knock snap |
| es-pop-dry-3.wav | pop-dry | neutral | earshot knock/double (MIT, made in code) | knock double |
| es-pop-dry-4.wav | pop-dry | neutral | earshot ui_pop/blip (MIT, made in code) | ui pop blip |
| es-pop-dry-5.wav | pop-dry | neutral | earshot fit/hit/bamboo_tok (MIT, made in code) | fit hit bamboo tok |
| es-pop-dry-6.wav | pop-dry | neutral | earshot pro_pop/tink (MIT, made in code) | pro pop tink |
| es-pop-dry-7.wav | pop-dry | punchy | earshot pro_pop_in/knock (MIT, made in code) | pro pop in knock |
| es-pop-dry-8.wav | pop-dry | neutral | earshot tap/knuckle (MIT, made in code) | tap knuckle |
| pop-dry.wav | pop-dry | neutral | Mixkit 2356 | Dry pop up notification alert |
| pop-dry-2.wav | pop-dry | neutral | Freesound 328119 by D.S.G. (CC0) | Pop 9 |
| pop-dry-3.wav | pop-dry | neutral | Freesound 541887 by D4XX (CC0) | pop up sound |
| pop-dry-4.wav | pop-dry | neutral | Freesound 665183 by el_boss (CC0) | Item or Material Pickup Pop 1 of 3 |
| pop-dry-5.wav | pop-dry | neutral | Freesound 824189 by Sadiquecat (CC0) | Pop in sfx |
| pop-dry-6.wav | pop-dry | neutral | Freesound 220208 by GameAudio (CC0) | Click Pop - two part |
| pop-dry-7.wav | pop-dry | punchy | Freesound 653369 by TriqyStudio (CC0) | SharpClick.wav |
| pop-dry-8.wav | pop-dry | neutral | Freesound 506545 by LilMati (CC0) | Pop 02 |
| pop-dry-9.wav | pop-dry | neutral | Freesound 218461 by thomasjaunism (CC0) | wood block |
| es-pop-soft-1.wav | pop-soft | soft | earshot ui_pop/soft take 11 (MIT, made in code) | ui pop soft |
| es-pop-soft-2.wav | pop-soft | soft | earshot pro_pop_in/round (MIT, made in code) | pro pop in round |
| es-pop-soft-3.wav | pop-soft | soft | earshot pro_pop_in/airy (MIT, made in code) | pro pop in airy |
| es-pop-soft-4.wav | pop-soft | soft | earshot pro_tap/soft (MIT, made in code) | pro tap soft |
| es-pop-soft-5.wav | pop-soft | soft | earshot tap/soft (MIT, made in code) | tap soft |
| es-pop-soft-6.wav | pop-soft | soft | earshot fit/land.light/finger_wood (MIT, made in code) | fit land.light finger wood |
| es-pop-soft-7.wav | pop-soft | soft | earshot knock/wood (MIT, made in code) | knock wood |
| es-pop-soft-8.wav | pop-soft | soft | earshot fit/land.light/fingertip_book (MIT, made in code) | fit land.light fingertip book |
| pop-soft.wav | pop-soft | soft | Mixkit 2358 | Long pop |
| pop-soft-2.wav | pop-soft | soft | Freesound 10893 by batchku (CC0) | pop-low_3.L.aif |
| pop-soft-3.wav | pop-soft | soft | Freesound 265115 by udoxas (CC0) | Popping |
| pop-soft-5.wav | pop-soft | soft | Freesound 343097 by edschaefer (CC0) | PlopEnhanced.wav |
| pop-soft-6.wav | pop-soft | soft | Freesound 341868 by edschaefer (CC0) | plop.wav |
| pop-soft-8.wav | pop-soft | soft | Freesound 182856 by qubodup (CC0) | Soft Balloon Pop.flac |
| es-riser-1.wav | riser | dark | earshot riser/dark (MIT, made in code) | riser dark |
| es-riser-2.wav | riser | dark | earshot riser/build (MIT, made in code) | riser build |
| es-riser-3.wav | riser | punchy | earshot riser/snatch (MIT, made in code) | riser snatch |
| es-riser-5.wav | riser | neutral | earshot pro_riser/air_gate (MIT, made in code) | pro riser air gate |
| es-riser-6.wav | riser | neutral | earshot riser/rush (MIT, made in code) | riser rush |
| riser.wav | riser | dark | Mixkit 1144 | Short space stutter intro riser (last 1.9 s, faded in) |
| riser-2.wav | riser | neutral | Freesound 561207 by Rizzard (CC0) | Riser |
| riser-3.wav | riser | neutral | Freesound 840719 by SoundEffectsForAll (CC0) | Simple Riser |
| riser-4.wav | riser | dark | Freesound 683667 by CogFireStudios (CC0) | dark riser buildup |
| riser-5.wav | riser | neutral | Freesound 674292 by TheEndOfACycle (CC0) | Reversed Crash Cymbal - Low |
| riser-6.wav | riser | neutral | Freesound 418724 by Lynx_5969 (CC0) | Reverse Cymbal.wav |
| riser-7.wav | riser | dark | Freesound 859482 by BeaconStudio (CC0) | Cinematic Riser #3 subtle |
| riser-8.wav | riser | dark | Mixkit 790 | Cinematic trailer riser |
| riser-9.wav | riser | dark | Freesound 511862 by AudioPapkin (CC0) | Riser Hit sfx 016.wav |
| scratch-1.wav | scratch | punchy | Freesound 43404 by simkiott (CC0) | record_scratch.wav |
| scratch-2.wav | scratch | neutral | Freesound 74385 by dland (CC0) | To Hell With Vinyl.wav |
| scratch-3.wav | scratch | punchy | Freesound 431779 by musicvision31 (CC0) | Record Scratch #6 |
| scratch-4.wav | scratch | neutral | Freesound 205984 by klangkonserve (CC0) | Scratch1.wav |
| scratch-5.wav | scratch | neutral | Freesound 668909 by ChuckChuckGoof (CC0) | Vinyl Scratch |
| scratch-6.wav | scratch | neutral | Mixkit 3097 | Cassette tape stretch |
| es-shutter-1.wav | shutter | neutral | earshot shutter/dslr (MIT, made in code) | shutter dslr |
| es-shutter-2.wav | shutter | punchy | earshot shutter/snap (MIT, made in code) | shutter snap |
| es-shutter-3.wav | shutter | soft | earshot shutter/mirror (MIT, made in code) | shutter mirror |
| es-shutter-4.wav | shutter | soft | earshot shutter/film (MIT, made in code) | shutter film |
| es-shutter-5.wav | shutter | neutral | earshot shutter/quick (MIT, made in code) | shutter quick |
| shutter.wav | shutter | neutral | Mixkit 1133 | Camera shutter click |
| shutter-2.wav | shutter | punchy | Mixkit 1433 | Camera lens shutter |
| shutter-3.wav | shutter | neutral | Mixkit 1434 | Nikon camera shutter |
| shutter-4.wav | shutter | neutral | Mixkit 1440 | Classic camera click |
| shutter-5.wav | shutter | neutral | Mixkit 1432 | Camera digital shutter |
| shutter-6.wav | shutter | soft | Mixkit 1438 | Vintage camera shutter |
| shutter-7.wav | shutter | soft | Mixkit 1439 | Camera closing lens |
| es-sweep-1.wav | sweep | soft | earshot swish/soft (MIT, made in code) | swish soft |
| es-sweep-10.wav | sweep | neutral | earshot whoosh_fast/crisp (MIT, made in code) | whoosh fast crisp |
| es-sweep-11.wav | sweep | soft | earshot fit/whoosh.short/bamboo_swish (MIT, made in code) | fit whoosh.short bamboo swish |
| es-sweep-2.wav | sweep | neutral | earshot swish/bright (MIT, made in code) | swish bright |
| es-sweep-3.wav | sweep | neutral | earshot swish/flick (MIT, made in code) | swish flick |
| es-sweep-4.wav | sweep | punchy | earshot swish/blade (MIT, made in code) | swish blade |
| es-sweep-5.wav | sweep | soft | earshot swipe/velvet (MIT, made in code) | swipe velvet |
| es-sweep-6.wav | sweep | soft | earshot swipe/glide (MIT, made in code) | swipe glide |
| es-sweep-7.wav | sweep | soft | earshot swipe/cloth (MIT, made in code) | swipe cloth |
| es-sweep-8.wav | sweep | neutral | earshot swipe/flick (MIT, made in code) | swipe flick |
| es-sweep-9.wav | sweep | neutral | earshot whoosh_fast/tight (MIT, made in code) | whoosh fast tight |
| sweep.wav | sweep | soft | Mixkit 166 | Fast small sweep transition |
| sweep-2.wav | sweep | neutral | Freesound 60013 by qubodup (CC0) | Whoosh |
| sweep-3.wav | sweep | soft | Mixkit 168 | Fast air sweep transition |
| sweep-4.wav | sweep | neutral | Freesound 19312 by martian (CC0) | classic double swwosh .wav |
| sweep-5.wav | sweep | neutral | Freesound 72191 by snowflakes (CC0) | whip03.wav |
| sweep-6.wav | sweep | soft | Freesound 59988 by qubodup (CC0) | SWOSH-01 44.1kHz |
| sweep-7.wav | sweep | neutral | Freesound 72190 by snowflakes (CC0) | whip02.wav |
| sweep-8.wav | sweep | neutral | Freesound 352719 by Dalesome (CC0) | Woosh (stick swung in the air) |
| sweep-9.wav | sweep | neutral | Freesound 72189 by snowflakes (CC0) | whip01.wav |
| sweep-fast.wav | sweep | neutral | Mixkit 3115 | Fast transitions swoosh |
| sweep-tech.wav | sweep | neutral | Mixkit 3120 | Technology transition slide |
| es-swell-1.wav | swell | soft | earshot reverse_swell/breath (MIT, made in code) | reverse swell breath |
| es-swell-3.wav | swell | dark | earshot reverse_swell/dark (MIT, made in code) | reverse swell dark |
| es-swell-4.wav | swell | neutral | earshot reverse_swell/short (MIT, made in code) | reverse swell short |
| es-swell-5.wav | swell | soft | earshot reverse_swell/ring (MIT, made in code) | reverse swell ring |
| es-swell-6.wav | swell | soft | earshot pro_whoosh_big/swell (MIT, made in code) | pro whoosh big swell |
| swell-2.wav | swell | neutral | Freesound 9523 by burnttoys (CC0) | cymbal-reversed-glassy-resonance.wav |
| swell-3.wav | swell | soft | Freesound 564442 by Fester993 (CC0) | Guitar Swell.wav |
| swell-4.wav | swell | soft | Freesound 235898 by deleted_user_2906614 (CC0) | Comb Swell |
| swell-5.wav | swell | soft | Freesound 864237 by D_Yonqui (CC0) | Watery Soft Riser |
| es-swipe-zoom-2.wav | swipe-zoom | neutral | earshot swish/zing (MIT, made in code) | swish zing |
| es-swipe-zoom-3.wav | swipe-zoom | neutral | earshot swish/stick (MIT, made in code) | swish stick |
| es-swipe-zoom-4.wav | swipe-zoom | neutral | earshot whoosh_fast/reverse (MIT, made in code) | whoosh fast reverse |
| es-swipe-zoom-5.wav | swipe-zoom | punchy | earshot swish/cane (MIT, made in code) | swish cane |
| swipe-zoom.wav | swipe-zoom | punchy | Mixkit 2627 | Fast swipe zoom |
| swipe-zoom-2.wav | swipe-zoom | punchy | Mixkit 2627 | Fast swipe zoom |
| swipe-zoom-3.wav | swipe-zoom | punchy | Mixkit 1492 | Cinematic whoosh fast transition |
| swipe-zoom-4.wav | swipe-zoom | neutral | Mixkit 2608 | Air zoom vacuum |
| swipe-zoom-5.wav | swipe-zoom | neutral | Mixkit 2625 | Fast air zoom |
| swipe-zoom-6.wav | swipe-zoom | punchy | Mixkit 1490 | Fast whoosh transition |
| swipe-zoom-7.wav | swipe-zoom | punchy | Mixkit 772 | Quick zoom impact |
| es-thud-1.wav | thud | punchy | earshot cut_hit/punch (MIT, made in code) | cut hit punch |
| es-thud-2.wav | thud | punchy | earshot cut_hit/kick (MIT, made in code) | cut hit kick |
| es-thud-3.wav | thud | soft | earshot knock/desk (MIT, made in code) | knock desk |
| es-thud-4.wav | thud | dark | earshot pro_pop_in/deep (MIT, made in code) | pro pop in deep |
| es-thud-5.wav | thud | punchy | earshot pro_impact/short (MIT, made in code) | pro impact short |
| thud.wav | thud | punchy | Mixkit 2182 | Wood hard hit |
| thud-2.wav | thud | punchy | Freesound 470710 by I.fekry (CC0) | traditional stamp.wav |
| thud-3.wav | thud | dark | Freesound 332668 by Reitanna (CC0) | big thud2.wav |
| thud-4.wav | thud | dark | Freesound 339114 by xggw (CC0) | thud.wav |
| thud-6.wav | thud | dark | Freesound 96137 by BMacZero (CC0) | Thud2.wav |
| thud-7.wav | thud | dark | Freesound 653370 by TriqyStudio (CC0) | DullThud.wav |
| thud-8.wav | thud | dark | Freesound 732783 by AVstudent (CC0) | One Heavy Thud |
| thud-9.wav | thud | neutral | Mixkit 2182 | Wood hard hit |
| es-tick-1.wav | tick | soft | earshot pro_hover_tick/soft (MIT, made in code) | pro hover tick soft |
| es-tick-2.wav | tick | neutral | earshot pro_hover_tick/ping (MIT, made in code) | pro hover tick ping |
| es-tick-3.wav | tick | neutral | earshot hover_tick/mid (MIT, made in code) | hover tick mid |
| es-tick-4.wav | tick | neutral | earshot hover_tick/high (MIT, made in code) | hover tick high |
| es-tick-5.wav | tick | soft | earshot fit/tick/domino (MIT, made in code) | fit tick domino |
| es-tick-6.wav | tick | neutral | earshot pro_click/tink (MIT, made in code) | pro click tink |
| es-tick-7.wav | tick | neutral | earshot click/tink (MIT, made in code) | click tink |
| tick.wav | tick | neutral | Mixkit 1117 | Classic click |
| tick-2.wav | tick | punchy | Freesound 384187 by malle99 (CC0) | Click Tick.wav |
| tick-3.wav | tick | neutral | Freesound 534094 by pbimal (CC0) | clock-tick-01.flac |
| tick-4.wav | tick | neutral | Freesound 422642 by trullilulli (CC0) | SFX Ambiance: Clock Tick |
| tick-6.wav | tick | neutral | Freesound 509714 by zmastafa102 (CC0) | Clock Bonmark Tick.wav |
| tick-7.wav | tick | neutral | Freesound 268108 by NenadSimic (CC0) | Button Tick |
| tick-8.wav | tick | punchy | Mixkit 1049 | Retract clock mechanism |
| tick-9.wav | tick | neutral | Freesound 361783 by cabled_mess (CC0) | Wall clock snippet 01 |
| whistle.wav | whistle | punchy | Mixkit 615 | Police short whistle |
| whistle-2.wav | whistle | punchy | Freesound 161662 by connersaw8 (CC0) | "Coach" Whistle.aiff |
| whistle-3.wav | whistle | punchy | Freesound 19825 by tommorawe (CC0) | Pfiff_whistle.wav |
| whistle-4.wav | whistle | punchy | Freesound 538422 by Rosa-Orenes256 (CC0) | Referee whistle sound.wav |
| whistle-5.wav | whistle | punchy | Freesound 817398 by Chaos-Kid (CC0) | Coach whistle |
| whistle-6.wav | whistle | punchy | Mixkit 615 | Police short whistle |
| whistle-7.wav | whistle | neutral | Freesound 151091 by ripper351 (CC0) | whistle .wav |
| es-whoosh-1.wav | whoosh | punchy | earshot whoosh_big/thump (MIT, made in code) | whoosh big thump |
| es-whoosh-10.wav | whoosh | punchy | earshot whoosh_fast/heavy (MIT, made in code) | whoosh fast heavy |
| es-whoosh-11.wav | whoosh | neutral | earshot whoosh_fast/sleeve (MIT, made in code) | whoosh fast sleeve |
| es-whoosh-2.wav | whoosh | neutral | earshot whoosh_big/thump_airy (MIT, made in code) | whoosh big thump airy |
| es-whoosh-3.wav | whoosh | dark | earshot whoosh_big/thump_deep (MIT, made in code) | whoosh big thump deep |
| es-whoosh-5.wav | whoosh | soft | earshot whoosh_big/swell (MIT, made in code) | whoosh big swell |
| es-whoosh-6.wav | whoosh | neutral | earshot whoosh_big/gust (MIT, made in code) | whoosh big gust |
| es-whoosh-7.wav | whoosh | soft | earshot pro_whoosh_big/windy (MIT, made in code) | pro whoosh big windy |
| es-whoosh-8.wav | whoosh | neutral | earshot pro_whoosh_big/tonal (MIT, made in code) | pro whoosh big tonal |
| es-whoosh-9.wav | whoosh | dark | earshot pro_whoosh_big/gritty (MIT, made in code) | pro whoosh big gritty |
| whoosh.wav | whoosh | neutral | Mixkit 1461 | Short wind swoosh |
| whoosh-2.wav | whoosh | neutral | Freesound 683096 by florianreichelt (CC0) | Woosh |
| whoosh-3.wav | whoosh | neutral | Freesound 332003 by LloydEvans09 (CC0) | whoosh.wav |
| whoosh-4.wav | whoosh | neutral | Freesound 427823 by Kinoton (CC0) | Whoosh #1 |
| whoosh-5.wav | whoosh | neutral | Freesound 171255 by qubodup (CC0) | Sliding Trailer Woosh |
| whoosh-6.wav | whoosh | dark | Freesound 648729 by AudioPapkin (CC0) | Cinematic Woosh SFX-010.wav |
| whoosh-7.wav | whoosh | punchy | Freesound 614170 by videofueralle (CC0) | Swishes_4_strong_fast.wav |
| whoosh-8.wav | whoosh | neutral | Mixkit 1468 | Cinematic transition wind swoosh |
| whoosh-cine.wav | whoosh | dark | Mixkit 1492 | Cinematic whoosh fast transition |
