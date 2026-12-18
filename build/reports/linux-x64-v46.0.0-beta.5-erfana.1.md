=== ERFANA-ELECTRON BUILD REPORT ===
STATUS: OK
PLATFORM: linux-x64
TAG: v46.0.0-beta.5-erfana.1
RELEASE: https://github.com/qodeca/erfana-electron/releases/tag/v46.0.0-beta.5-erfana.1
MACHINE: Fedora Linux 45 (Workstation Edition), 12th Gen Intel Core i7-12700, 20 threads, 31 GiB RAM + 8 GiB swap; build root /home/marcinobel/Projects/erfana-electron/.local/build (btrfs, local NVMe); free disk 461 GB before, 373 GB after (root uses 147 GB)
TOOLCHAIN: Fedora 45, kernel 7.3.9-300.fc45.x86_64, clang 24.0.0git (llvm 87a9299d09d9) from the checkout, Node v26.15.1, Python 3.15.3, git 2.56.1, gh 2.104.0, minisign 2.0.1; build-tools ed66b88160bd; ERFANA_BUILD_JOBS=14
ELECTRON_REF: v46.0.0-beta.5   ELECTRON_VERSION: 46.0.0-beta.5   CHROMIUM: 160.0.8195.20
ELECTRON_BASE: bab941f47f6a95134f2c721f6e4e496c79c6b19b   ELECTRON_PATCHED: 6b423194496aa285fc9c849f426fa951f2050dd6
SERIES_COMMIT: 09065a6ef1f87c5f86c7adfeea3e1e6fe9eac2aa (series content built and packaged; BUILD-INFO-linux-x64.json); kit at test/publish time 56699c02efb1 (build/ changes only, no series change)
TIMINGS: preflight 0, tools 0, checkout 1, init 0, sync 53, build 79 (first run, stopped at TS2769) + 57 (after fix-3 hotfix) + 5 (after fix-6 hotfix), package 0, test about 3 per run, publish 3 min; total machine time about 3 h 25 min (21:47 to 08:26, with waits for owner and coordinator)
TESTS:
  G0 patches + manifests: PASS
  G7 versions: PASS (electron 46.0.0-beta.5, chrome 160.0.8195.20, node 26.15.0)
  G1 spec subset: FAIL, accepted by the coordinator (2 failed, 970 passed, 1034 skipped; 0 "--ozone-platform=wayland" lines): chromium.spec.ts:5082 font fallback "should use Helvetica for sans-serif on Mac, and Arial on Windows and Linux"; chromium.spec.ts:6484 navigator.usb "supports device.forget()"
  G3 probe: not run (manual)
FILES (sha256  bytes  name):
  6f1bf51f46661464ae647018cbcfe543034c3b3f0d2f7f26d0584c02ad3b7ddf  722  BUILD-INFO-linux-x64.json
  e77d280152da087e461c77ee1cd25113e5270de31c5f3bc5c8c36fbd85f960bb  40440317  chromedriver-v46.0.0-beta.5-linux-x64.zip
  ec599113721a2e8b47b2d3673f89b325b7853beb66b9b6e6120792d0e3636870  131047248  electron-v46.0.0-beta.5-linux-x64.zip
  9313e1cd8dd7f7a35ea6ea2b9988c82e5b323b1f837f3e9e9cbde977b22557f3  111767573  mksnapshot-v46.0.0-beta.5-linux-x64.zip
  (plus SHASUMS256-linux-x64.txt 410 bytes and .minisig 10611 bytes; node-v46.0.0-beta.5-headers.tar.gz was already on the release and was not replaced)
SIGNATURE: SHASUMS256-linux-x64.txt verified with build/keys/linux-x64.pub (by the script, and again by me after a fresh gh download: signature OK, all 4 sha256 OK, API sizes match, release isPrerelease=true)
NEW_KEY: /home/marcinobel/Projects/erfana-electron/.local/keys/erfana-electron-linux-x64.key
WARNINGS:
  - Built on Fedora 45, not Ubuntu 24.04 (owner's decision). use_sysroot = true (gn default, Debian sysroot from the sync); the newest symbol the electron binary needs is GLIBC_2.25. Fedora packages: see the new BUILD.md section "Linux x64 on Fedora".
  - fix-3 typings hotfix applied in place (delta series/electron/hotfix-46-fix3-typings.delta.patch, tree 6cfe1716 -> b3e9e47e), resumed --from build.
  - fix-6 webview fullscreen hotfix applied in place (delta series/electron/hotfix-46-webview-fullscreen.delta.patch, tree b3e9e47e -> d78af046), resumed --from build; state/electron-head updated to 6b423194.
  - The first G1 runs were invalid: the tests ran on the owner's live GNOME Wayland desktop and on Fedora's 640x480 Xvfb screen. Fixed in the kit (56699c0).
  - ALLOW_TEST_FAILURES=1 was set only for a "--from test --no-upload" run. Its failures were exactly the two accepted ones. Then "--only publish" ran without it.
  - Font fallback evidence: with dejavu-sans-fonts installed Chromium got "Liberation Sans"; with Liberation hidden it got "Noto Sans"; with a DejaVu-only FONTCONFIG_FILE the spec PASSED (logs test-font-*.log in 20261218-075914-*).
  - navigator.usb evidence: the host has an internal USB device (vendorId 0x8087, productId 51, empty product string). The spec checks only "if (haveDevices)", and CI has no devices.
  - The python3-dbusmock install (with dbus-x11 and dejavu-sans-fonts) cancelled a pending GNOME Software offline update. The owner can reschedule it.
ERROR: none
QUESTIONS: Please store the secret key at /home/marcinobel/Projects/erfana-electron/.local/keys/erfana-electron-linux-x64.key in 1Password. Please merge build/keys/linux-x64.pub and the BUILD.md Fedora section from this branch.
=== END REPORT ===
