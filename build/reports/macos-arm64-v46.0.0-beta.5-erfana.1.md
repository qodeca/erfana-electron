=== ERFANA-ELECTRON BUILD REPORT ===
STATUS: OK
PLATFORM: macos-arm64
TAG: v46.0.0-beta.5-erfana.1
RELEASE: https://github.com/qodeca/erfana-electron/releases/tag/v46.0.0-beta.5-erfana.1 (pre-release, not draft)
MACHINE: macOS 27.3 (26C62), Apple M1 Max, 10 cores, 64 GB RAM, root /Users/marcinobel/Projects/erfana-electron-release/.local/build, free disk 632 GB before / 453 GB after
TOOLCHAIN: macOS 27.3, Xcode 27.3 (27C47), SDK 27.3, Metal toolchain present, Rosetta 2 not installed (optional), Node 24.21.0, Python 3.14.7, git 2.54.0 (Apple Git-157), gh 2.103.0, minisign 0.12
ELECTRON_REF: v46.0.0-beta.5   ELECTRON_VERSION: 46.0.0-beta.5   CHROMIUM: 160.0.8195.20
ELECTRON_BASE: bab941f47f6a95134f2c721f6e4e496c79c6b19b   ELECTRON_PATCHED: f274706d885d4c82b3af3cd94454d029a7346487 (tree d78af046de9c171558a0d9cdf2202bdc044b06fa)
SERIES_COMMIT: 09065a6ef1f87c5f86c7adfeea3e1e6fe9eac2aa (checkout ran on 99e21a8; hotfixes from 2e6a74a and 09065a6 applied in place)
TIMINGS: preflight 0, tools 0, checkout 4, init 3, sync 40, build 121 (failed: fix-3 typecheck) + 62 (after fix-3 hotfix) + 2 (after fix-6 hotfix, failed G7) + 2 (retry), package 0, test 410 (first G1 run, 7 failures) + 3 (final G1, CI=1), publish 3; total ~650 min
TESTS:
  G0 patches + manifests: PASS
  G7 versions: PASS (46.0.0-beta.5 160.0.8195.20 26.15.0)
  G1 spec subset: PASS (966 passed; webview, api-web-contents, api-debugger, chromium, api-session; CI=1, kit 09065a6)
  G3 probe: not run (manual)
FILES (sha256  bytes  name):
  cd4550ccc5890340bc878a5dea978658fccbda3f7b173bfe1fe8c835eba1f707  785  BUILD-INFO-darwin-arm64.json
  12f1ea3fec9408649d722b15aa6f8dfb07266b577bf4438a738a577861cfc37d  21392020  chromedriver-v46.0.0-beta.5-darwin-arm64.zip
  57893c963e0d19bc531ced5504e4ef85ac5f473f7581fb344aa378a2bf971452  125558337  electron-v46.0.0-beta.5-darwin-arm64.zip
  e09838fb33b2bca33a29c66f0a35373c0e1525656eab09e54c2cc3803e4a7289  93371207  mksnapshot-v46.0.0-beta.5-darwin-arm64.zip
  c155ff9217cfa3a6f5a1f862cbcf63f67cfa6708924e1b9504510d198f3cb5e2  358611  node-v46.0.0-beta.5-headers.tar.gz
  (+ SHASUMS256-macos-arm64.txt 523 bytes, SHASUMS256-macos-arm64.txt.minisig 313 bytes)
SIGNATURE: SHASUMS256-macos-arm64.txt verified with build/keys/macos-arm64.pub (by the publish step, and again independently from a fresh gh release download: minisign -V OK, trusted comment "erfana-electron v46.0.0-beta.5-erfana.1 macos-arm64"; shasum -c OK for all 5 files; sizes match the release asset list)
NEW_KEY: none (existing key used)
WARNINGS:
  - Two hotfixes applied in place in the build tree instead of a fresh checkout, then resumed --from build: fix-3 typings (series 2e6a74a, series/electron/hotfix-46-fix3-typings.delta.patch, commit 5b4c40b9) and fix-6 webview fullscreen (series 09065a6, series/electron/hotfix-46-webview-fullscreen.delta.patch, commit f274706d; working diff matched the delta patch blob-for-blob).
  - After the fix-6 rebuild, out/Release/Electron Framework.framework had lost its Versions/Current and top-level symlinks (bundle dirs re-copied, package_framework stamp not re-run), so G7 failed with a dyld "Library not loaded". Removed only obj/electron/run_electron_framework_package.stamp and resumed --from build; the symlinks were recreated and the published zip contains them (checked with unzip -Z).
  - Earlier G1 run (before fix 6, old kit): 7 failures; 6 passed in an awake targeted rerun (setBackgroundThrottling x4, navigator.serial, openDevTools dock) = environment; webview fullscreen (macOS) failed and was fixed by fix 6. The final G1 is clean.
  - Rosetta 2 not installed (not needed). Build-only git config (kit 99e21a8) worked; global ~/.gitconfig untouched.
ERROR: none
QUESTIONS: none
=== END REPORT ===
