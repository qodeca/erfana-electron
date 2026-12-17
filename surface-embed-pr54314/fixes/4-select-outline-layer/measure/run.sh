#!/bin/bash
# Select outline lag test. Usage: run.sh [direct|webview ...]   (default: both)
# APP defaults to the patched build; point it at a stock Electron to check the method alone
# (there the new command fails and only the two controls are measured).
D=/Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314
APP=${APP:-$D/build/electron-src/src/out/Testing/Electron.app}
HERE=$D/fixes/4-select-outline-layer/measure
mkdir -p "$HERE/out"
for mode in ${*:-direct webview}; do
  echo "== $mode"
  # Through `open`, so the window is a normal front app and macOS composites it at the display rate.
  open -n -W -a "$APP" --args "$HERE" --out="$HERE/out" --mode=$mode
  echo "   exit=$?  result: $HERE/out/result-$mode.json"
done
