```
=== ERFANA-ELECTRON BUILD REPORT ===
STATUS: OK
PLATFORM: windows-x64
TAG: v46.0.0-beta.5-erfana.1
RELEASE: https://github.com/qodeca/erfana-electron/releases/tag/v46.0.0-beta.5-erfana.1
MACHINE: Windows 11 Enterprise 25H2 build 26200.9711, Intel Xeon W-2295 (18 cores / 36 threads), 63.7 GB RAM, Dell Precision 5820, SATA SSD (NTFS). Build root C:\b (moved from <clone>\.local\build, which is now a junction to C:\b). Free disk on C: 795 GB before, 670 GB after
TOOLCHAIN: Windows 10.0.26200; compile used Electron's packaged Windows toolchain 8254f4cd2f (VS "2026", from src\build\win_toolchain.json). Installed but not used by the compile: Visual Studio Community 2026 18.13.12514.329 (MSVC 14.52.37025), Windows SDK 10.0.28000.2957 with Debugging Tools 10.0.28000.2957. Node v24.22.2, Python 3.14.7, git 2.56.0.windows.4, gh 2.103.3, minisign 2.0.1, build-tools ed66b88160bda3f2297af1fbb610e505ee144e76
ELECTRON_REF: v46.0.0-beta.5   ELECTRON_VERSION: 46.0.0-beta.5   CHROMIUM: 160.0.8195.20
ELECTRON_BASE: bab941f47f6a95134f2c721f6e4e496c79c6b19b   ELECTRON_PATCHED: ba268fe5c4c8d60f9df0fb07349e0e7515d1dc5a
SERIES_COMMIT: 09065a6ef1f87c5f86c7adfeea3e1e6fe9eac2aa (series built; kit used for package/test/publish: 3ae16f8b0dc21ab7ce6f6299e0b7733ed422ef36)
TIMINGS: preflight 0, tools 1, checkout 2, init 1, sync 104, build 68 (first attempt, stopped at a 280-character path) + 52 (resume from C:\b) + 8 (incremental after fix 6), package 0, test 4, publish 5 – about 245 min of run time (waiting time between runs not counted)
TESTS:
  G0 patches + manifests: PASS
  G7 versions: PASS (46.0.0-beta.5 160.0.8195.20 26.15.0)
  G1 spec subset: PASS with 1 accepted failure (ALLOW_TEST_FAILURES=1, coordinator's decision) – final run: 958 passed, 1 failed, 1047 skipped (2008). Failed: chromium.spec.ts:2151 "applies Chrome's local UNC path rules" (environment, see WARNINGS). The run before it: 957 passed, 2 failed (the same test, plus a theme-color timeout that passed alone and in the final run). All webview.spec.ts tests passed (129 tests, 12 skipped).
  G3 probe: not run (manual)
FILES (sha256  bytes  name):
  21a98a48055a2e5c46995c71ab4d883f2e5a0b3990e0c9ec577b6265e44da618  974  BUILD-INFO-win32-x64.json
  e743cbdaaab2a4f0ffe3e83c92978fffe67ec66d78544a86821b06004fb652a9  33022735  chromedriver-v46.0.0-beta.5-win32-x64.zip
  15f50059dec4e5063f7db76fe7cf594d32f1a32169bee55eabf37ebce201d439  165040145  electron-v46.0.0-beta.5-win32-x64.zip
  6e284044af95888e9a5495fc94b92d0a26ddd46ab1cdacbb5db0fd3b487a91bd  140776774  mksnapshot-v46.0.0-beta.5-win32-x64.zip
  ed1a3af80e9f9ef35c964a32bd5a26195bbdf585471ad3c56384c5bb4e3b267e  1343206  node-v46.0.0-beta.5-win-x64.lib
  (node-v46.0.0-beta.5-headers.tar.gz was already on the release and was not replaced; see WARNINGS)
SIGNATURE: SHASUMS256-windows-x64.txt verified with build/keys/windows-x64.pub – independent check after a fresh download into an empty folder: minisign 2.0.1 "Signature and comment signature verified", trusted comment "erfana-electron v46.0.0-beta.5-erfana.1 windows-x64"; sha256sum -c: 5/5 OK; sizes of all 8 downloaded files equal the GitHub API sizes. Key: minisign2 SLH-DSA key (public key id DB752346DEA76958, created with minisign -G -W)
NEW_KEY: C:\Users\marcinobel.marcin-win-dev\Projects\erfana-electron\.local\keys\erfana-electron-windows-x64.key
WARNINGS:
  - Two hotfixes were applied in place in the Electron checkout and committed there as Qodeca: fix 3 typings (series 2e6a74a, series/electron/hotfix-46-fix3-typings.delta.patch; tree 6cfe1716… -> b3e9e47e…, commit a8fa9380ad34599301429f497b3fb7344f91bef6) and fix 6 webview fullscreen (series 09065a6, series/electron/hotfix-46-webview-fullscreen.delta.patch; tree b3e9e47e… -> d78af046de9c171558a0d9cdf2202bdc044b06fa, commit ba268fe5c4c8d60f9df0fb07349e0e7515d1dc5a). Each was followed by a resume with -From build.
  - Build root moved: the first compile stopped at ninja 32588/47556 with GetFullPathNameA(...v8_union_cssimagevalue_..._videoframe.h): GetLastError() = 206, because the path was 280 characters. A subst drive (B:) then failed in tools/typescript (validate_tsconfig.py: "path is on mount 'C:', start on mount 'B:'"). The root was moved to C:\b (the owner chose it), and the build resumed without recompiling.
  - The "\b" in the root C:\b is read as an escape by some spec code: webview.spec.ts:1276 logged "ERR_FAILED (-2) loading 'file:///C:/%08electronsrcelectronspec%0Cixtures/pages/blank.html'" to stderr. The test passed, but a root without \b \f \n \r \t \v after a backslash is safer.
  - G1 accepted failure: chromium.spec.ts:2151 – "Command failed: net share efsae34825=C:\b\electron\src\electron\spec\fixtures\file-system\fsa-unc-... System error 5 has occurred. Access denied" (Polish Windows: "Odmowa dostępu"). `net share` needs administrator rights, and this session was not elevated. The series has no UNC or file-system-access code.
  - G1 flaky in the first test run only: api-web-contents.spec.ts:5978 did-change-theme-color "Test timed out in 30000ms" (parallel set). It passed alone (2799 ms) and in the final run.
  - First run problems fixed in the kit during this build: build-tools wanted branch.autosetuprebase=always in the global git config (worked around with a build-only GIT_CONFIG_GLOBAL; the kit now does this); DEPOT_TOOLS_WIN_TOOLCHAIN=0 was overridden by build-tools (now the packaged toolchain is the default); G7 read '' from electron.exe in PowerShell (GUI-subsystem program; fixed with | Out-String); node.lib was missing for the native spec fixtures (fixed: electron.lib copied to gen\node_headers\Release\node.lib, and node-v<ver>-win-x64.lib staged for publish).
  - node-v46.0.0-beta.5-headers.tar.gz on the release (358611 bytes) came from another platform. This machine's own copy is 358587 bytes, so the archives are not byte-identical across platforms. Not replaced, as the script intends.
  - Global git config on this PC: the first run's preflight set core.autocrlf=false, core.filemode=false and core.longpaths=true globally (owner approved). Later runs used a build-only config at C:\b\gitconfig-build.
  - Defender exclusions added by the owner for <clone>\.local and C:\b. They could not be checked from this session, because viewing them needs admin.
  - Node printed DEP0190 deprecation warnings from build-tools (child process with shell=true).
ERROR: n/a
QUESTIONS: Please store the secret key at NEW_KEY in 1Password. Coordinator: merge build/keys/windows-x64.pub from this branch into main.
=== END REPORT ===
```
