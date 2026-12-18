=== ERFANA-ELECTRON BUILD REPORT ===
STATUS: FAILED-TESTS
PLATFORM: macos-arm64
TAG: v46.0.0-beta.5-erfana.1
RELEASE: https://github.com/qodeca/erfana-electron/releases/tag/v46.0.0-beta.5-erfana.1 (not created – publish not reached; files staged locally)
MACHINE: macOS 27.3 (26C62), Apple M1 Max, 10 cores, 64 GB RAM, root /Users/marcinobel/Projects/erfana-electron-release/.local/build, free disk 632 GB before / 452 GB after
TOOLCHAIN: macOS 27.3, Xcode 27.3 (27C47), SDK 27.3, Metal toolchain present, Rosetta 2 not installed (optional), Node 24.21.0, Python 3.14.7, git 2.54.0 (Apple Git-157), gh 2.103.0, minisign 0.12
ELECTRON_REF: v46.0.0-beta.5   ELECTRON_VERSION: 46.0.0-beta.5   CHROMIUM: 160.0.8195.20
ELECTRON_BASE: bab941f47f6a95134f2c721f6e4e496c79c6b19b   ELECTRON_PATCHED: 5b4c40b9dec39cc29d6c6a3dd1c502274877c0e6 (tree b3e9e47e8ef424383d977357ccff33da0f5d6b14; was 05291d3ab7 before the hotfix)
SERIES_COMMIT: 2e6a74a (first run on 99e21a8)
TIMINGS: preflight 0, tools 0, checkout 4, init 3, sync 40, build ~121 (failed: typecheck) + 62 after hotfix, package 0, test ~410 (one serial test hung ~6.8 h); total ~640 min
TESTS:
  G0 patches + manifests: PASS
  G7 versions: PASS (46.0.0-beta.5 160.0.8195.20 26.15.0)
  G1 spec subset: FAIL – 7 failed / 959 passed / 1040 skipped (2008):
    api-web-contents.spec.ts:6390 setBackgroundThrottling() > on a page nobody can see > stops producing frames again once re-enabled
    api-web-contents.spec.ts:6407 setBackgroundThrottling() > on a page nobody can see > stops producing frames when re-enabled after a hide, and resumes when shown
    api-web-contents.spec.ts:6425 setBackgroundThrottling() > on a page nobody can see > stops a cross-site iframe producing frames once re-enabled
    api-web-contents.spec.ts:6459 setBackgroundThrottling() > on a page nobody can see > resumes background-paused video while disabled
    chromium.spec.ts:5393 navigator.serial > does not return a port if select-serial-port event is not defined (timed out; wall time 24,420,719 ms)
    api-web-contents.spec.ts:1712 openDevTools() API > docks bottom (last-used) when openDevTools() is called from dom-ready
    webview.spec.ts:664 <webview> tag > requestFullscreen from webview > should make parent frame element fullscreen too (macOS)
  G3 probe: not run (manual)
FILES (sha256  bytes  name):  staged, NOT uploaded:
  d2bb673d415f8b5d21dbe1d2315e9eaac838ccb7fa39b80aaff18888356c96e1  785  BUILD-INFO-darwin-arm64.json
  12f1ea3fec9408649d722b15aa6f8dfb07266b577bf4438a738a577861cfc37d  21392020  chromedriver-v46.0.0-beta.5-darwin-arm64.zip
  a8dec1d3ea989420a97e5fbe0e390873be8619c4d8ca9c94b2a2288fd6ce8213  125563761  electron-v46.0.0-beta.5-darwin-arm64.zip
  7a4d2b519d8a15a1af2adebb15bfeb8065dff5eaec6bcffb265211bdf3c8c365  93371207  mksnapshot-v46.0.0-beta.5-darwin-arm64.zip
  c155ff9217cfa3a6f5a1f862cbcf63f67cfa6708924e1b9504510d198f3cb5e2  358611  node-v46.0.0-beta.5-headers.tar.gz
SIGNATURE: NOT verified (publish step not reached; nothing signed)
NEW_KEY: none (existing key used)
WARNINGS: fix-3 typings hotfix applied in place (series 2e6a74a, delta series/electron/hotfix-46-fix3-typings.delta.patch), resumed --from build. Rosetta 2 not installed (not needed). The script's G1 line says "(0 failing entries)" although 7 tests failed – its failure parser missed vitest's "FAIL |parallel|"/"× " lines. Build-only git config (kit 99e21a8) worked; global ~/.gitconfig untouched.
ERROR: n/a (FAILED-TESTS) – test log /Users/marcinobel/Projects/erfana-electron-release/.local/build/logs/20261217-231254-v46.0.0-beta.5-erfana.1/test.log
QUESTIONS: Are these 7 G1 failures acceptable (none is in BUILD.md's known-failure list)? If yes, this machine publishes with `ALLOW_TEST_FAILURES=1 build/build-macos.sh --ref v46.0.0-beta.5 --rev 1 --from test` (re-runs the ~7 h subset) or `--from publish` if skipping the re-run is acceptable.
=== END REPORT ===
