#!/bin/bash
# host side: start.sh <container-name> <x11|wayland> [volume] [image] [platform]
B=/Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314
N=$1; MODE=$2; VOL=${3:-se-build-arm64}; IMG=${4:-surface-embed-probe:arm64}
docker run -d --name $N --init --ulimit core=0 --shm-size=2g --user 1000:1000 -e HOME=/tmp/home -v $VOL:/build:ro $IMG tail -f /dev/null >/dev/null
docker exec -u 0 $N mkdir -p /ctl /tmp/probe
docker cp /private/tmp/claude-501/s/442829008759/scratchpad/ctl/. $N:/ctl/
COPYFILE_DISABLE=1 tar -C $B/probe-app-linux --no-xattrs -cf - . | docker exec -i -u 0 $N tar -C /tmp/probe -xf -
docker exec -u 0 $N chown -R 1000:1000 /tmp/probe
docker exec -d $N bash -c "/ctl/session.sh $MODE $5 > /tmp/session.log 2>&1"
for i in $(seq 1 30); do docker exec $N grep -q session-ready /tmp/session.log 2>/dev/null && break; sleep 0.5; done
docker exec $N sh -c 'cat /tmp/session.log /tmp/session.env'
