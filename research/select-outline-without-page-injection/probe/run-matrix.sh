#!/bin/bash
# Runs the probe matrix sequentially (bash, so word splitting works).
cd "$(dirname "$0")"
E=/Users/marcinobel/Projects/erfana/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron
while read -r h t s os; do
  [ -z "$h" ] && continue
  echo "== $h $t $s os=$os guard=${GUARD:-}"
  perl -e 'alarm 110; exec @ARGV' "$E" main.js --host=$h --tool=$t --scroll=$s --os=${os:-0} 2>&1 | grep -E "RESULT|TIMEOUT|Error" | cut -c1-500
done
