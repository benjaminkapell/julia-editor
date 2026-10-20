#!/bin/zsh
# Installs (or updates) the 07:00 morning job: scripts/morning.mjs via launchd.
set -e
ROOT="${0:A:h:h}"
NODE="$(command -v node)"; [[ -x /opt/homebrew/bin/node ]] && NODE=/opt/homebrew/bin/node
PLIST="$HOME/Library/LaunchAgents/com.bens-bta-editor.morning.plist"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.bens-bta-editor.morning</string>
  <key>ProgramArguments</key><array><string>$NODE</string><string>$ROOT/scripts/morning.mjs</string></array>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${NODE:h}:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>7</integer><key>Minute</key><integer>0</integer></dict>
  <key>AbandonProcessGroup</key><true/>
  <key>StandardOutPath</key><string>$ROOT/morning.log</string>
  <key>StandardErrorPath</key><string>$ROOT/morning.log</string>
</dict></plist>
PL
launchctl bootout "gui/$(id -u)/com.bens-bta-editor.morning" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Morning job installed: every day at 07:00 ($PLIST)"
