#!/bin/bash
# run-probe.sh <tag> <checks> [extra electron/app args...]
. /tmp/session.env
TAG="$1"; CHECKS="$2"; shift 2
mkdir -p /tmp/out /tmp/probe-tmp
FLAGS="--no-sandbox"
if [ "$PROBE_MODE" = wayland ]; then FLAGS="$FLAGS --ozone-platform=wayland"; unset DISPLAY; else FLAGS="$FLAGS --ozone-platform=x11"; fi
cd /tmp
exec ${PROBE_ELECTRON:-/build/electron} $FLAGS /tmp/probe --out=/tmp/out --tag="$TAG" --checks="$CHECKS" --tmp=/tmp/probe-tmp "$@" >/tmp/out/log-$TAG.txt 2>&1
