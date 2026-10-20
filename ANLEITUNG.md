# BTA Studio: Installation fürs Team

BTA Studio macht aus unseren Podcast-Clips TikTok-Clips mit Motion Graphics (und auf Wunsch Captions). Es läuft komplett auf deinem Mac. Claude plant dabei die Grafiken und prüft Fakten, und zwar mit **deinem eigenen Claude-Konto**.

## Was du brauchst

- Einen **Mac mit Apple-Chip** (M1, M2, M3, M4 …) und **macOS 14 (Sonoma) oder neuer**.
  Prüfen: Apfel-Menü oben links → „Über diesen Mac“. Dort muss bei „Chip“ „Apple M…“ stehen.
- Ein **GitHub-Konto** (kostenlos, github.com). Ben lädt dich ins Projekt ein, die Einladung kommt per E-Mail: **„Accept invitation“** klicken.
- Ein eigenes **Claude-Konto mit Pro oder Max** (claude.ai).
- Ca. **10 GB freien Speicher** und 20 Minuten Zeit für die Installation.

## Installieren (einmalig)

1. Öffne **github.com/benjaminkapell/bta-studio** (eingeloggt mit deinem GitHub-Konto).
2. Klicke auf den grünen Knopf **„Code“** → **„Download ZIP“**.
3. Öffne die ZIP-Datei in deinem Downloads-Ordner (Doppelklick), es entsteht der Ordner `bta-studio-main`.
4. Im Ordner: **Rechtsklick** auf **„BTA Studio installieren“** → **„Öffnen“** → noch einmal **„Öffnen“**.
   (Beim ersten Mal muss es Rechtsklick sein, sonst blockiert der Mac die Datei.)
5. Ein Terminal-Fenster öffnet sich und führt dich durch alles. Dabei:
   - fragt der Mac evtl. nach deinem **Mac-Passwort**: eintippen (man sieht beim Tippen nichts, das ist normal), Enter.
   - öffnet sich der Browser für **GitHub**: anmelden und den Code aus dem Terminal eingeben.
   - öffnet sich der Browser für **Claude**: mit deinem Claude-Konto anmelden und bestätigen.
6. Wenn **„✓ Fertig!“** steht, öffnet sich BTA Studio. Den Download-Ordner `bta-studio-main` kannst du danach löschen.

BTA Studio findest du ab jetzt im **Programme-Ordner** oder über Spotlight (⌘ + Leertaste, „BTA Studio“).

## Benutzen

1. **Clip reinziehen** (9:16, MP4 oder MOV), Gast eintragen, auswählen ob der Clip **schon Captions hat** oder ein **roher Clip** ist, Look wählen.
2. Der Balken zeigt, wie weit die Analyse ist. Danach siehst du den Plan: Momente, Grafiken, Alternativen.
3. Grafiken prüfen, Texte anpassen, **Fakten mit ⚠️ abhaken** und dann **Render**. Danach öffnet der Knopf **„Show final video in Finder“** das fertige Video.

**Der Schalter „✦ New graphics for every clip“** (oben rechts) ist bei dir zu Beginn **aus**. Aus heißt: Claude sucht für jeden Moment die passende Grafik aus der Bibliothek. Eingeschaltet baut Claude für jeden Moment eine neue Grafik nur für diesen Clip. Das sieht besser aus, braucht aber **viel mehr Claude-Nutzung** (5–8 Minuten pro Grafik). Schalte ihn nur ein, wenn dein Claude-Konto das hergibt.

## Clip Alert

Im Tab **„Clip Alert“** (oben rechts) trägst du ein, wonach Leute gerade auf TikTok suchen, eins pro Zeile, zum Beispiel „Gehalt Fußballprofi“. Dann klickst du **Run**. BTA Studio sucht in den 20 neuesten Folgen den stärksten Moment zu jedem Begriff und schreibt eine fertige Nachricht an Lucas: Folge, Zeitstempel, Link direkt zur Stelle, Hook und Caption-Entwurf. Das dauert bei 4 Begriffen etwa eine Minute.

- **„Copy for WhatsApp“** kopiert die Nachricht, du fügst sie einfach in WhatsApp ein.
- **„Save to Downloads“** legt alle Nachrichten eines Durchlaufs als Datei in deinen Downloads-Ordner.
- Findet BTA Studio zu einem Begriff nichts wirklich Passendes, steht dort **„No message“**. Das ist Absicht: lieber kein Clip als ein schwacher.
- Ältere Durchläufe findest du im Auswahlfeld über den Ergebnissen.

## Updates

Wenn Ben etwas Neues gebaut hat, erscheint oben rechts der Knopf **„⬆ Update“**. Draufklicken → **„Update now“**. BTA Studio startet von selbst neu, deine Clips bleiben, wie sie sind. Während ein Clip gerade analysiert oder gerendert wird, wartet das Update.

## Wenn etwas nicht geht

- Auf der Startseite steht ein gelber Kasten **„BTA Studio isn’t fully set up“**: Dort steht, was fehlt und was zu tun ist. Meistens hilft: **„BTA Studio installieren“ noch einmal öffnen**. Das ist gefahrlos und repariert die Installation.
- **Claude nicht angemeldet:** Terminal öffnen (Spotlight → „Terminal“), `claude auth login` eintippen, Enter, im Browser anmelden.
- BTA Studio zeigt **„kann nicht starten“**: App beenden (⌘Q) und neu öffnen. Hilft das nicht, schick Ben die Datei `server.log` aus dem Ordner `bta-studio` in deinem Benutzerordner.
