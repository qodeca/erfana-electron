#!/bin/bash
# How the patched Electron (PR #54314 head d2ebbd30 + 3 fixes) was synced and built on 2026-12-17.
# Not meant to be run blindly end to end - each block is the exact command that was used.
B=/Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314/build
ROOT=/Users/marcinobel/Projects/erfana-electron-build/electron-src   # $B/electron-src is a symlink to this
# The checkout must NOT sit under a folder that has a node_modules/ (see NOTE below).

# 0. Prerequisites done by the owner (need sudo): Xcode 27.3 selected, license accepted, Metal toolchain downloaded.
#    sudo xcode-select -s /Applications/Xcode.app; sudo xcodebuild -license accept; xcodebuild -downloadComponent MetalToolchain

# 1. Electron checkout with the fixes (already in $ROOT/src/electron, uncommitted):
#    git -C $ROOT/src/electron checkout d2ebbd30a541893d96f9ecfa5b9cb26b50bd6745
#    git -C $ROOT/src/electron apply $B/../fixes/combined.patch

# 2. Source sync (shallow, about 15 min, 33 GB). Applies Electron's Chromium patches incl. the two new ones.
#    $B/sync.sh --no-history            > $B/logs/sync-2.log

# 3. Build config + macOS 26.5 SDK download (config lands in $B/build-tools/configs/evm.se54314.json):
#    cd $B/build-tools && node src/e init se54314 --root=$ROOT -i testing --remote-build none --use-https --force

# 4. Build (local only, ninja -j 12). args.gn = import("//electron/build/args/testing.gn") + mac_sdk_path (26.5 SDK).
#    cd $B/build-tools && node src/e build --gen only
#    cd $B/build-tools && node src/e build -k0          > $B/logs/build-3.log
#    Result: $ROOT/src/out/Testing/Electron.app

# 5. Re-test: $B/../fixes/retest/run.sh

# NOTE: with the checkout under /Users/marcinobel/Projects/erfana/, Chromium's TypeScript build steps
# (tools/typescript/ts_library.py) walk up the folder tree, find Erfana's own node_modules/ and fail
# (build-2.log: //ui/webui/resources/tools/eslint:build_ts - type clash with erfana/node_modules/@types/estree,
# then "Undeclared dependencies to definition files"). Hence the checkout lives outside the Erfana folder.
