#!/bin/zsh
# BTA Studio installieren: one double-click (right-click → Öffnen the first time) sets up everything on a
# teammate's Mac. Safe to run again: it only adds what's missing, and it also repairs a broken setup.
# Needs: a Mac with an Apple chip (M1 or newer), macOS 14+, a GitHub account invited to the repo,
# and an own Claude account (Pro or Max).

REPO="benjaminkapell/bta-studio"
DIR="$HOME/bta-studio"
STEP=""

say_step() { STEP="$1"; print -P "\n%B%F{green}▸ $1%f%b"; }
fail() {
  print -P "\n%B%F{red}✗ Das hat nicht geklappt: $STEP%f%b"
  print "  $1"
  print "  Mach ein Foto oder einen Screenshot von diesem Fenster und schick es Ben."
  print "\nDu kannst das Fenster jetzt schließen."
  exit 1
}

clear
print -P "%BBTA Studio installieren%b"
print "Das dauert beim ersten Mal 10–20 Minuten. Zwischendurch fragt der Mac evtl. nach deinem"
print "Mac-Passwort (beim Tippen sieht man nichts, das ist normal) und es öffnet sich zweimal der"
print "Browser zum Anmelden (GitHub und Claude). Lass dieses Fenster offen, bis „Fertig“ steht."

say_step "1/8  Mac prüfen"
[[ "$(uname -m)" == "arm64" ]] || fail "BTA Studio braucht einen Mac mit Apple-Chip (M1 oder neuer)."
MAJOR=$(sw_vers -productVersion | cut -d. -f1)
(( MAJOR >= 14 )) || fail "BTA Studio braucht macOS 14 (Sonoma) oder neuer. Bitte erst macOS aktualisieren."
print "  Apple-Chip, macOS $(sw_vers -productVersion): passt."

say_step "2/8  Homebrew (Installationshelfer für Mac-Werkzeuge)"
if ! command -v brew >/dev/null 2>&1 && [[ ! -x /opt/homebrew/bin/brew ]]; then
  print "  Homebrew wird installiert. Wenn nach dem Passwort gefragt wird: dein Mac-Passwort eingeben, Enter."
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)" || fail "Homebrew ließ sich nicht installieren."
fi
eval "$(/opt/homebrew/bin/brew shellenv)" || fail "Homebrew wurde nicht gefunden."
print "  Homebrew ist da."

say_step "3/8  Werkzeuge: git, GitHub, Node, ffmpeg, Python"
brew install git gh node ffmpeg python@3.12 || fail "brew install hat nicht funktioniert."

say_step "4/8  Bei GitHub anmelden (für BTA Studio und spätere Updates)"
if ! gh auth status >/dev/null 2>&1; then
  print "  Gleich öffnet sich der Browser. Melde dich mit deinem GitHub-Konto an, das Ben ins Projekt eingeladen hat."
  print "  Im Terminal steht ein Code (z. B. ABCD-1234): den im Browser eingeben."
  gh auth login --hostname github.com --git-protocol https --web || fail "Die GitHub-Anmeldung hat nicht geklappt."
fi
gh auth setup-git || fail "GitHub ist angemeldet, aber git konnte nicht eingerichtet werden."
gh repo view "$REPO" >/dev/null 2>&1 || fail "Dein GitHub-Konto hat (noch) keinen Zugriff auf $REPO. Bitte Ben, dich einzuladen, und nimm die Einladung per E-Mail an."

say_step "5/8  BTA Studio herunterladen"
if [[ -d "$DIR/.git" ]]; then
  git -C "$DIR" -c rebase.autoStash=true pull --rebase --autostash --quiet || fail "BTA Studio ließ sich nicht aktualisieren."
  print "  Schon da, auf den neuesten Stand gebracht: $DIR"
else
  [[ -e "$DIR" ]] && mv "$DIR" "$DIR.alt-$(date +%Y%m%d-%H%M%S)"
  gh repo clone "$REPO" "$DIR" -- --quiet || fail "BTA Studio ließ sich nicht herunterladen."
  print "  Heruntergeladen nach $DIR"
fi
cd "$DIR" || fail "Der Ordner $DIR fehlt."

say_step "6/8  Programmteile installieren (Renderer, Whisper, Apple Vision)"
npm ci --no-audit --no-fund || npm install --no-audit --no-fund || fail "npm install hat nicht funktioniert."
npx playwright install chromium || fail "Der Renderer (Chromium) ließ sich nicht installieren."
PYTHON=/opt/homebrew/bin/python3.12
[[ -x .venv/bin/python ]] || "$PYTHON" -m venv .venv || fail "Python ließ sich nicht einrichten."
.venv/bin/pip install -q --upgrade pip && .venv/bin/pip install -q -r requirements.txt || fail "Whisper/Apple Vision ließen sich nicht installieren."
print "  Lade das Whisper-Modell (ca. 1,6 GB, einmalig) …"
.venv/bin/python -c "from huggingface_hub import snapshot_download; snapshot_download('mlx-community/whisper-large-v3-turbo')" || fail "Das Whisper-Modell ließ sich nicht laden."

say_step "7/8  Claude einrichten (mit deinem eigenen Claude-Konto)"
export PATH="$HOME/.local/bin:$PATH"
if ! command -v claude >/dev/null 2>&1; then
  curl -fsSL https://claude.ai/install.sh | bash || fail "Claude Code ließ sich nicht installieren."
  export PATH="$HOME/.local/bin:$PATH"
fi
if ! claude auth status --json 2>/dev/null | grep -q '"loggedIn": true'; then
  print "  Gleich öffnet sich der Browser: mit deinem Claude-Konto (Pro oder Max) anmelden und bestätigen."
  claude auth login --claudeai || fail "Die Claude-Anmeldung hat nicht geklappt."
fi
print "  Claude ist angemeldet."

say_step "8/8  Die App „BTA Studio“ in den Programme-Ordner legen"
TMP=$(mktemp -d)
gh release download --repo "$REPO" --pattern 'BTA-Studio-mac.zip' --dir "$TMP" --clobber || fail "Die App ließ sich nicht herunterladen."
ditto -x -k "$TMP/BTA-Studio-mac.zip" "$TMP/app" || fail "Die App ließ sich nicht entpacken."
osascript -e 'tell application "BTA Studio" to quit' >/dev/null 2>&1
rm -rf "/Applications/BTA Studio.app"
ditto "$TMP/app/BTA Studio.app" "/Applications/BTA Studio.app" || fail "Die App ließ sich nicht nach „Programme“ kopieren."
xattr -dr com.apple.quarantine "/Applications/BTA Studio.app" 2>/dev/null
rm -rf "$TMP"

print -P "\n%B%F{green}✓ Fertig!%f%b BTA Studio ist installiert."
print "  Öffne „BTA Studio“ über den Programme-Ordner oder Spotlight (⌘ + Leertaste, „BTA Studio“)."
print "  Updates kommen später per Klick in der App (Knopf „⬆ Update“ oben rechts)."
open -a "BTA Studio"
print "\nDu kannst dieses Fenster jetzt schließen."
