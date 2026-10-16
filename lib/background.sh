#!/bin/sh
# Runs a program as a utility-priority task: macOS keeps it mostly on the efficiency cores and gives
# the app (the player, the graphics) the fast cores first. Used for the background preview clips.
# Playwright starts Chromium through this script with BROLL_CHROMIUM set to the real browser.
if [ -n "$BROLL_CHROMIUM" ]; then exec /usr/sbin/taskpolicy -c utility "$BROLL_CHROMIUM" "$@"; fi
exec /usr/sbin/taskpolicy -c utility "$@"
