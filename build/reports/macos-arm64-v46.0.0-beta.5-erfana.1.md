=== ERFANA-ELECTRON BUILD REPORT ===
STATUS: BLOCKED
PLATFORM: macos-arm64
TAG: v46.0.0-beta.5-erfana.1
RELEASE: https://github.com/qodeca/erfana-electron/releases/tag/v46.0.0-beta.5-erfana.1 (not created – nothing uploaded)
MACHINE: macOS 27.3 (26C62), Apple M1 Max, 10 cores, 64 GB RAM, root /Users/marcinobel/Projects/erfana-electron-release/.local/build, free disk 632 GB before / 518 GB after
TOOLCHAIN: macOS 27.3, Xcode 27.3 (27C47), SDK 27.3, Metal toolchain present, Rosetta 2 not installed (optional), Node 24.21.0, Python 3.14.7, git 2.54.0 (Apple Git-157), gh 2.103.0, minisign 0.12
ELECTRON_REF: v46.0.0-beta.5   ELECTRON_VERSION: 46.0.0-beta.5   CHROMIUM: 160.0.8195.20
ELECTRON_BASE: bab941f47f6a95134f2c721f6e4e496c79c6b19b   ELECTRON_PATCHED: 05291d3ab7c4ca3bcf5b3cd0bac404671f76f91d
SERIES_COMMIT: 99e21a8deaf3c89a95873cbcb7561b3cb04785cb
TIMINGS: preflight 0, tools 0, checkout 4, init 3, sync 40, build ~121 (failed at 60914/79443 edges; retry --from build failed after 33 s); total ~168 min
TESTS:
  G0 patches + manifests: PASS (all series and chromium patches applied; sync OK)
  G7 versions: n/a (not built)
  G1 spec subset: n/a (not built)
  G3 probe: not run (manual)
FILES (sha256  bytes  name):
  (not published)
SIGNATURE: NOT verified (nothing signed or uploaded)
NEW_KEY: none (existing key used)
WARNINGS: Rosetta 2 not installed (preflight WARN, not needed so far). Build-only git config (<root>/gitconfig-build, kit commit 99e21a8) worked: preflight OK, global ~/.gitconfig untouched.
ERROR: step build (ninja target //electron:electron_lib_typecheck), failed twice with the same error.
  Cause (inferred): series/electron/erfana-fix-3-guest-lifetime-on-embedder-reload.diff (Electron commit 995a74e05b "fix: destroy <webview> guests when their embedder document is replaced") adds
    embedder.on('-frame-document-replaced' as any, (_event: Electron.Event, frameTreeNodeId: number, isMainFrame: boolean) => {...})
  in lib/browser/guest-view-manager.ts. With the event name cast to any, TypeScript resolves the call against the last on() overload in typings/internal-electron.d.ts ('-before-unload-fired', 2-arg listener) and rejects the 3-arg listener. Likely fix in the series: declare '-frame-document-replaced' in typings/internal-electron.d.ts, or cast the listener too. Not applied – the prompt forbids improvising series fixes.
  Logs: /Users/marcinobel/Projects/erfana-electron-release/.local/build/logs/20261217-201229-v46.0.0-beta.5-erfana.1/build.log (first) and .../20261217-230421-v46.0.0-beta.5-erfana.1/build.log (retry)
  Error excerpt:
    [12 processes, 92/18530 @ 3.3/s : 27.707s ] ACTION //mojo/public/mojom/base:base_js__generator(//build/toolchain/mac:clang_arm64)
    [12 processes, 93/18530 @ 3.3/s : 28.037s ] ACTION //electron:electron_lib_typecheck(//build/toolchain/mac:clang_arm64)
    FAILED: gen/electron/electron_lib_typecheck.stamp 
    ../../third_party/cpython3/host/bin/python3 -ES ../../electron/build/npm-run.py --silent typecheck -- --project /Users/marcinobel/Projects/erfana-electron-release/.local/build/electron/src/electron/tsconfig.electron.json --stamp /Users/marcinobel/Projects/erfana-electron-release/.local/build/electron/src/out/Release/gen/electron/electron_lib_typecheck.stamp
    NPM script 'typecheck' failed with code '1':
    lib/browser/guest-view-manager.ts:272:5 - error TS2769: No overload matches this call.
      The last overload gave the following error.
        Argument of type '(_event: Electron.Event, frameTreeNodeId: number, isMainFrame: boolean) => void' is not assignable to parameter of type '(event: { preventDefault: () => void; readonly defaultPrevented: boolean; }, proceed: boolean) => void'.
          Target signature provides too few arguments. Expected 3 or more, but got 2.
    
    272     (_event: Electron.Event, frameTreeNodeId: number, isMainFrame: boolean) => {
            ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    
      typings/internal-electron.d.ts:240:5 - The last overload is declared here.
        240     on(event: '-before-unload-fired', listener: (event: Electron.Event, proceed: boolean) => void): this;
                ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    
QUESTIONS: Fix the typecheck error in erfana-fix-3-guest-lifetime-on-embedder-reload.diff (series change – owner/coordinator call), push it to main, then this machine can resume with `build/build-macos.sh --ref v46.0.0-beta.5 --rev 1 --from checkout` (the checkout step re-applies the series; ~60k of 79k compile edges are already built and will be reused).
=== END REPORT ===
