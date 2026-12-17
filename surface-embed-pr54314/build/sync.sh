#!/bin/bash
# gclient sync of Chromium + deps for the patched Electron checkout. Run from anywhere.
B=/Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314/build
export PATH="$B/build-tools/third_party/depot_tools:$PATH"
export CHROMIUM_BUILDTOOLS_PATH="$B/electron-src/src/buildtools"
export DEPOT_TOOLS_METRICS=0
cd "$B/electron-src" || exit 1
[ -f .gclient ] || gclient config --name src/electron --unmanaged https://github.com/electron/electron || exit 1
cd src || exit 1
date
gclient sync --with_branch_heads --with_tags -v "$@"
rc=$?
date
echo "SYNC_EXIT=$rc"
exit $rc
