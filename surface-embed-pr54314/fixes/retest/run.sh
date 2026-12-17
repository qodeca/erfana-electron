#!/bin/bash
# Re-test of the patched Electron build with probe-app-fixed. Usage: run.sh [step ...]  (default: all)
D=/Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314
APP=${APP:-$D/build/electron-src/src/out/Testing/Electron.app}
BIN=$APP/Contents/MacOS/Electron
P=$D/probe-app-fixed; O=$D/fixes/retest/out; T=$D/fixes/retest/tmp; L=$D/fixes/retest/logs
run() { tag=$1; shift; echo "== $tag: $*"; "$BIN" "$P" --out=$O --tag=$tag --tmp=$T --emulate-fix3=0 "$@" > $L/$tag.log 2>&1; echo "   exit=$?"; }
front() { tag=$1; shift; echo "== $tag (front app): $*"; open -n -W -a "$APP" --args "$P" --out=$O --tag=$tag --tmp=$T --emulate-fix3=0 "$@"; echo "   exit=$?"; }
steps=${*:-a b t5c rl dbg k3 k4 dbg2}
for s in $steps; do case $s in
  a)    run p-a --checks=1,2,3,6,5,9,10,13 ;;
  b)    run p-b --checks=1,2,4,5b ;;
  t5c)  run p-t5c --checks=5c ;;
  rl)   run p-rl --checks=7b --watchdog=120000 ;;
  dbg)  run p-dbg --checks=7 --cycles=56 ;;
  dbg2) run p-dbg2 --checks=7c --cycles=50 --heavy-site=https://www.bbc.com/ --allow-host=www.bbc.com ;;
  k3)   front p-k3 --checks=8 ;;
  k4)   front p-k4 --checks=8b ;;
esac; done
