# Surface Embed `<webview>` – fixes for the three macOS defects

**Date:** 2026-12-17 (built and re-tested the same day, 12:34–17:25) · **For:** the owner of Erfana · **Machine:** this Mac (Apple M1 Max, arm64, macOS 27.3, Xcode 27.3)
**Target:** Electron draft PR electron/electron#54314, head `d2ebbd30a541893d96f9ecfa5b9cb26b50bd6745`, Chromium 155.0.8046.0
**Follows:** `surface-embed-macos-test.md` (the test that found the defects)

## 0. Update 2026-12-17 evening – fixes 4 and 5 built and tested

**What this was.** Two more Chromium patches were added to the same build: **fix 4** (the Select outline drawn by Chromium itself, glued to the element) and **fix 5** (Phone / Tablet mode no longer turns Erfana's own clicks into touches). Both were compiled into the local build, tested, and the port series and backup were updated. Details in section 8.

**Result in one line.** Fix 4 works as designed – its outline never lagged in 2,218 captured frames; fix 5 works after two corrections that the test showed were needed; fixes 1–3 show no regression.

| | Result |
|---|---|
| Fix 4 – outline lag | New outline off in **0 of 2,218** in-app captures (9 scroll/animation scenarios × page and `<webview>`); the in-page control 0 of 2,218; the old DevTools highlight off in 964 of 2,218 (up to 60 px, 213 px under animation). Compiled with **no change** to product code; one test-file fix |
| Fix 5 – touch emulation | All 4 presets: Erfana's own button stays mouse (both click paths, no hang); the page becomes touch with a full tap. Before: host click became touch, automated host click hung, renderer crash on the 2nd click (reproduced). **First version had two defects**, both fixed in the patch (section 8.2) |
| Fixes 1–3 | Re-test: same outcomes as the first run in every check (section 8.3) |
| Still open | Real-screen pictures (screen locked again); a rare renderer self-check race in fix 5 (2 of 5 runs, only if a tab leaves Phone mode within 0.3 s of a tap while another tab stays in it); unit/browser tests compiled but not run (≈2 h build each); `port-check origin/main` fails on a new upstream Electron change (not ours) |

## 1. Summary in plain words

**What this was.** The macOS test of Electron's new `<webview>` (built on a Chromium mechanism called Surface Embed) found three defects. I found the causes, wrote three fixes, and – after you installed Xcode – built a patched Electron on this Mac and ran the test app against it. These fixes are for testing and for offering to the Electron project, not for shipping in Erfana.

**Result in one line.** The patched Electron built, and **all three fixes work**; the other checks that could be re-run gave the same results as before.

| # | Defect | Before (unpatched test build) | After (patched build) | Verdict |
|---|---|---|---|---|
| 1 | Page drawn at the wrong size under CSS `transform: scale()` | Page re-laid-out at 400 / 600 / 1200 px wide and drawn too small or cut off | Page stays 800 px wide at every scale, no resize events, picture fills the box exactly, all clicks land right; rotation no longer resizes it | **Fixed** |
| 2 | Code cannot move keyboard focus from the page back to the app | 4 of 4 ways failed (typed text went to the page) | 4 of 4 ways work (typed text goes to the app's field); mouse click still works | **Fixed** – with one test limit, below |
| 3 | Old page keeps running after the app window reloads | 0 of 4 old pages destroyed, 2 left running | 4 of 4 destroyed, 0 left, with no help from the test app | **Fixed** |

**What you should know.**

- **One fix needed a correction to compile.** Fix 3 as first written failed Electron's own type check (one missing type line). Corrected; the patch files are refreshed. Fixes 1 and 2 compiled unchanged.
- **The screen was locked during the re-test** (you were away). Checks that read the page from inside the app are valid. Two things could not be repeated: (a) pictures taken of the real screen, (b) the full keyboard walk of check 8 (click into the page and type, Tab order, Cmd+F) – it needs the test app to be the front app on an unlocked screen. The focus fix itself was measured by check 8b under the same conditions as the earlier failing run, so that before/after comparison is fair. **Check 8 should be run once more with the screen unlocked** – 10 seconds, command in section 5.4.
- **The source checkout sits outside the project folder for now**, in `/Users/marcinobel/Projects/erfana-electron-build/` (47 GB), with a link from `build/electron-src`. Reason in section 5.3 – it cannot build from inside the Erfana folder without a workaround. A copy of the finished app is inside the project: `run/darwin_arm64-patched/Electron.app`.
- **Nothing was posted** on GitHub. The draft comment in section 6 is updated to say the fixes are built and tested.

## 2. Where everything is

All paths are under `/Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314/` (git-ignored).

| What | Path |
|---|---|
| Patch for defect 1 (apply to the PR's Electron checkout) | `fixes/1-transform-scale.patch` |
| Patch for defect 2 | `fixes/2-focus-return-to-host.patch` |
| Patch for defect 3 | `fixes/3-guest-lifetime-on-embedder-reload.patch` |
| All three together | `fixes/combined.patch` |
| The two Chromium changes as plain Chromium diffs (for a Chromium code review) | `fixes/chromium/1-surface-embed-transform-size.diff`, `fixes/chromium/2-surface-embed-blur-returns-focus.diff` |
| Test app copy with the defect 3 stand-in (`--emulate-fix3=1`) | `probe-app-fixed/` |
| Evidence for defect 3 (result files, run logs) | `fixes/evidence/` |
| Electron checkout with the changes applied (not committed) – the one that was built | `build/electron-src/src/electron` (a link; real place `/Users/marcinobel/Projects/erfana-electron-build/electron-src/src/electron`) |
| First copy of that checkout, from before the build (lacks the type-line correction) | `build/electron-fixes/` |
| **Patched Electron app (copy inside the project)** | `run/darwin_arm64-patched/Electron.app` |
| Build output | `build/electron-src/src/out/Testing/` (14 GB) |
| Re-test runner, results, pictures, logs | `fixes/retest/` |
| Build recipe, settings and logs | `build/REBUILD.sh`, `build/sync.sh`, `build/args.gn`, `build/evm.se54314.json.copy`, `build/logs/` |
| Patch files as they were before the build | `fixes/v1-before-build/` |
| Chromium 155 source files I read (part of the tarball, 966 MB) | `source/chromium-src/` |
| Electron's build tooling (cloned, not installed) | `build/build-tools/` |

Patches 1 and 2 each add one line to the same list file (`patches/chromium/.patches`), so applying both one after the other needs that one line merged by hand. `combined.patch` avoids this.

## 3. Results of the re-test on the patched build

Test app: `probe-app-fixed`, with its stand-in for fix 3 switched **off** (`--emulate-fix3=0`), so fix 3 is tested as the real patch. Runner: `fixes/retest/run.sh`. Result files: `fixes/retest/out/results-p-*.json`; pictures: `fixes/retest/out/shots/` (38 files); run logs: `fixes/retest/logs/`. "Before" numbers are from `surface-embed-macos-shots/raw/` (the unpatched CI build of the same commit). Every run exited 0; no crash and no failed internal assertion in any log (this build has Chromium's extra self-checks, "DCHECKs", switched on).

### 3.1 The three fixed checks

| Check | Before | After |
|---|---|---|
| 5 – `transform: scale()` on a wrapper, box 800 × 500 | Guest width 400 / 600 / 1200 at 0.5 / 0.75 / 1.5, one resize event each; at 0.5 the right-edge marker was missing, at 0.75 it sat at 449 instead of 599, at 1.5 missing; 2 of 4 clicks missed at 0.5 | Guest width 800 at every scale, 0 resize events; right-edge marker at 399 / 599 / 1199 (exactly as expected); 4 of 4 clicks right at every scale. Picture: `p-a-c5-scale-0.5-capturePage.png` and the 0.75 / 1.5 ones |
| 5c – transform on the `<webview>` itself | `scale(0.5)` → 400 × 250; `scaleX(0.5)` → 400 × 500; `rotate(10deg)` → 875 × 631; resize event each time | 800 × 500 and 0 resize events in all seven cases |
| 5b – the other scale methods (debugging-protocol scale, zoom factor, CSS zoom) | – | Unchanged from before (same numbers) |
| 8b – move focus to a host field by code, then type "ab" | `hostInput.focus()`: host got "", guest got "ab". Same for `webview.blur()` first, blur of the inner element first, and `win.webContents.focus()` first. Mouse click: worked | All four: host got "ab", guest got "". Mouse click: still works |
| 7b – 4 host reloads | 0 of 4 old guests destroyed within 4 s; `webview#3` and `webview#6` left; 3 page processes | 4 of 4 destroyed; only `window#1` left; 1 page process |

Two notes on 8b. In the plain `hostInput.focus()` case the guest still answered "I have focus" at the moment of the check, although the keys went to the host as they should – a leftover worth a look in review, not a failure of the test. And both the before and the after run of 8b were made while another app was in front, so they compare like with like.

### 3.2 Regression set

| Check | Result on the patched build | Same as before? |
|---|---|---|
| 1 – Surface Embed active | `<embed type="application/x-chromium-surface-embed">`, token matches, own process | Yes |
| 2 – overlay over a live page | Overlay tint 139,182,252 over page 244,244,244; 1,525 of 5,750 pixels changed under it between two captures | Yes (internal capture; screen capture not possible – locked screen. The earlier run of this same check had the same capture error) |
| 3 – pointer events | Overlay click → overlay 1 / guest 0; with `pointer-events:none` → guest got the click at 371, 211; wheel 0 → 240 px; click-to-handler median 32 ms, max 33 ms | Yes |
| 4 – panel resize | Host frame time p50 33.4 ms, p95 35.2 ms, 0 dropped of 151; guest drew 151 frames, 150 re-layouts; page edge off in **0 of 151** internal captures | Yes for the internal captures. The 38 real-screen captures could not be taken (locked screen), and the native-view comparison drew no frames while locked |
| 6 – per-project profile | Guest session is the project session; cookie 1 in project, 0 in default; cookie file written | Yes |
| 9 – `display:none` | Guest kept, state / field / scroll kept, 0 frames while hidden | Yes |
| 10 – CSP | Erfana's policy works; blocked only by `object-src 'none'` | Yes |
| 13 – real site | `https://example.com/` loads | Yes |
| 7 – 56 debugger-attached closes | 56 of 56 destroyed across 7 ways to close, no process crash; the three host reloads inside this check now also destroy the guest | Yes (and better: before, this is where the reload leak was first seen) |
| 7c – issue #53819 recipe, 50 re-mounts of `https://www.bbc.com/` | 50 re-mounts, 3,447 commands sent, no crash | Yes |
| 8 – full keyboard walk (click + type, Tab, Cmd+F) | **Not valid – screen locked, test app not in front.** Tab and Shift+Tab still walked host → guest fields → host in order | To be re-run unlocked |

### 3.3 What is still not proven

- Check 8 on an unlocked screen (see above), and fix 2 with two `<webview>`s side by side and with switching apps and back – the cases I named as the risk of that patch.
- Real-screen pictures for checks 2 and 4 on the patched build.
- Electron's own test suite was not run (the two new tests in `spec/webview.spec.ts` compile into the tree but were not executed).
- Scale above 1 is the right size but slightly soft, as predicted (section 4.1, "Known limit").
- The `pdf` folder check from the first round ("only one class implements each interface") is now settled by the build: everything compiled and linked.

## 4. The three defects

Words used: "guest" is the page inside the `<webview>`; "host" is the app's own window page; "browser process" is Electron's main program, which owns all pages.

### 4.1 Defect 1 – CSS transform scale draws the page at the wrong size

**Root cause (Chromium).** The Surface Embed element tells the guest how big it is using the wrong rectangle.

- `components/surface_embed/renderer/surface_embed_web_plugin.cc:349-351` sets the guest's size (`local_frame_size`) to the size of `last_window_rect_`.
- That rectangle comes from `third_party/blink/renderer/core/exported/web_plugin_container_impl.cc:1181-1193`. With the feature `AvoidEmbeddedContentViewLocation` on (`third_party/blink/renderer/platform/runtime_enabled_features.json5:818-822`, "stable", switched on around Chromium 153) it is computed with `LocalToAbsoluteRect`, which gives the element's outline **after** CSS transforms.
- So at `scale(0.5)` an 800 × 500 element reports 400 × 250, and the guest re-lays-out at 400 wide.
- The layer that shows the guest still has the size **before** transforms (`web_plugin_container_impl.cc:245`, `layer_->SetBounds(Size())`), and the compositor applies the transform to that layer again. A 400 px picture in an 800 px layer, drawn at half size, covers 200 px – a quarter of the box.

This matches every number in the test: 200 of 400 px at 0.5; 450 of 600 px at 0.75 (600/800 × 600); and the 10° rotation giving 875 × 631, which is exactly the outline of a rotated 800 × 500 box (800·cos10° + 500·sin10° = 874.7; 800·sin10° + 500·cos10° = 631.3). An ordinary `<iframe>` does not have the problem because it reports its size before transforms.

**Fix.** Give the guest the element's size before transforms – the same size the layer already uses.

- New method `UntransformedSize()` on `blink::WebPluginContainer` (`third_party/blink/public/web/web_plugin_container.h`), implemented in `WebPluginContainerImpl` as `return Size();`.
- `surface_embed_web_plugin.cc` uses it:

```cpp
  pending_visual_properties.rect_in_local_root = last_window_rect_;
  pending_visual_properties.local_frame_size = container_->UntransformedSize();
```

The position on screen (`rect_in_local_root`) keeps the transformed rectangle, as it should.

**Result (tested, section 3.1).** Guest width stays 800 at every scale, no resize events, picture fills the scaled box, clicks land right.

**Known limit of this patch.** At scales above 1 the picture will be the right size but slightly soft, because the guest still draws at its normal sharpness and is then enlarged. Stock `<webview>` asks the page to draw sharper in that case (`compositing_scale_factor`); for a Surface Embed guest Chromium ignores that value today (`third_party/blink/renderer/core/frame/web_frame_widget_impl.cc:2031`, the guest counts as a top-level page). I left that out to keep the patch small. Scaling down (the Phone/Tablet case) is not affected.

**For Erfana.** The advice from the first report stands: use the debugging-protocol scale, which works on both engines.

### 4.2 Defect 2 – code cannot move keyboard focus back to the host

**Root cause (Chromium).** When the Surface Embed element loses focus, the browser process is told – and does nothing.

- `components/surface_embed/browser/surface_embed_host.cc:198-202` (Chromium 155 numbering):

```cpp
  if (!focused) {
    // TODO(crbug.com/508638062): the <embed> element in the parent frame lost
    // focus. Should we remove the page focus from the embedded page?
    return;
  }
```

- With the old `<webview>` the guest sat in its own frame, so `hostInput.focus()` made the host renderer report "this frame has focus now" and the browser process switched pages. With Surface Embed the host page has a single frame (the first test measured 1 frame), which already counts as focused, so no such report is sent (inferred from the code). The only signal is the element's blur, which is dropped at the lines above.
- The browser process therefore keeps the guest as "the page with keyboard focus" and keeps sending keys there, while the host's `document.activeElement` says the input has focus. That is exactly what the test saw (host field got "", guest got "ab").
- A mouse click works because a click goes through the browser process, which switches the focused page itself. Tab works because leaving the guest with Tab explicitly clears the guest's focus (`content/browser/web_contents/web_contents_view_child_frame.cc:275-282`).
- `win.webContents.focus()` from the main process does not help because it only focuses the native view (`content/browser/web_contents/web_contents_impl.cc:7142-7145`), which already has focus.

**Fix.** Handle the blur: if the guest holds keyboard focus, hand it to the parent page.

- `surface_embed_host.cc`, in `OnEmbedElementFocused`:

```cpp
  if (!focused) {
    if (content::SurfaceEmbedConnector* connector = GetConnector()) {
      connector->OnEmbedElementBlurred();
    }
    return;
  }
```

- New method on the connector (`content/public/browser/surface_embed_connector.h`, implemented in `content/browser/surface_embed/surface_embed_connector_impl.cc`):

```cpp
void SurfaceEmbedConnectorImpl::OnEmbedElementBlurred() {
  if (!parent_web_contents_ ||
      !ContainsOrIsFocusedWebContents(child_web_contents())) {
    return;
  }
  parent_web_contents()->SetAsFocusedWebContentsIfNecessary();
}
```

- Two cases stay ignored on purpose, and the patch moves those checks above the blur handling: a blur caused by the whole window losing focus (otherwise switching apps would take focus from the guest for good), and a blur that arrives while the browser process is itself in the middle of focusing the element.

**Result (tested, section 3.1).** `hostInput.focus()`, and `webview.blur()`, while the guest has focus move the keys to the host. Click keeps working; the Tab walk needs one more run on an unlocked screen. `win.webContents.focus()` alone still will not move focus – the app has to focus a host element.

**Risk.** Focus code is easy to get subtly wrong. The basic case now passes; two `<webview>`s side by side and switching apps and back are still untested.

### 4.3 Defect 3 – the old guest stays alive after the host reloads

**Root cause (the Electron PR).** After the PR, nothing destroys a guest when the host page's document goes away.

- Before the PR the guest lived inside the host's frame tree, so replacing the host document destroyed it. The PR makes the guest an independent page owned by the browser process and keeps it alive on attach (`keep_alive_ = this` in `WebContents::OnAttachedToEmbedder`, `shell/browser/api/electron_api_web_contents.cc`). Chromium's own notes say this split is by design: the user of Surface Embed owns the guest (`components/surface_embed/guest_view_vs_surface_embed.md:44`).
- The PR destroys the guest in two cases only (`lib/browser/guest-view-manager.ts`): when the element is removed from the page (`detachGuest`, line 210-229, reached from the element's `disconnectedCallback`, `lib/renderer/web-view/web-view-element.ts:72`) and when the host is destroyed (`will-destroy`, line 241). A reload or navigation removes no element and destroys no host, so neither runs.
- A third path explains why only some guests leak: when a new `<webview>` gets the same element number as an old one, the old guest is destroyed (line 187-195). After a reload the numbers start again, so an old guest dies only if the new page happens to create a `<webview>` with the same number. In the test 2 of 4 were left.

**Fix (Electron only, no Chromium change).**

- `shell/browser/api/electron_api_web_contents.cc`, in `DidFinishNavigation`: whenever a frame gets a new document (also an error page), emit an internal event:

```cpp
  if (!navigation_handle->IsSameDocument()) {
    Emit("-frame-document-replaced",
         navigation_handle->GetFrameTreeNodeId().value(),
         navigation_handle->IsInPrimaryMainFrame());
  }
```

- `lib/browser/guest-view-manager.ts`: on that event destroy the guests that were created by the replaced frame, or by a frame that no longer exists; and destroy all of a host's guests when the host's renderer process crashes.
- Two regression tests in `spec/webview.spec.ts` ("guest lifetime"): host navigates away, and host reloads.

**Test result of the patch itself:** section 3.1 (4 of 4 destroyed, 0 left). The listener needed one added type line in `typings/internal-electron.d.ts` to pass Electron's type check – included in the refreshed patch.

**Earlier test – the rule, not the patch.** Before the build existed I ran the same rule from the test app's main process (`probe-app-fixed`, flag `--emulate-fix3=1`) on the unpatched test build:

| Run (check 7b – 4 host reloads) | Old guests destroyed within 4 s | Guests left at the end | Page processes at the end (host included) |
|---|---|---|---|
| Unpatched, stand-in off | 0 of 4 | 2 (`webview#3`, `webview#6`) | 3 |
| Unpatched, stand-in on | 4 of 4 | 0 | 1 |

Commands (both exited 0):

```
run/darwin_arm64/Electron.app/Contents/MacOS/Electron probe-app-fixed --out=fixes/evidence/out --tag=rl-emulate0 --checks=7b --tmp=fixes/evidence/tmp --watchdog=120000 --emulate-fix3=0
run/darwin_arm64/Electron.app/Contents/MacOS/Electron probe-app-fixed --out=fixes/evidence/out --tag=rl-emulate1 --checks=7b --tmp=fixes/evidence/tmp --watchdog=120000 --emulate-fix3=1
```

Result files: `fixes/evidence/out/results-rl-emulate0.json`, `results-rl-emulate1.json`. No screenshots – this check has nothing to show on screen.

**Workaround Erfana can use on an unpatched Surface Embed build** (main process, public APIs only):

```js
hostWebContents.on('did-frame-navigate', (e, url, code, text, isMainFrame) => {
  if (!isMainFrame) return;
  for (const g of webContents.getAllWebContents()) {
    if (g.getType() === 'webview' && !g.isDestroyed() && g.hostWebContents === hostWebContents) g.close();
  }
});
```

(The test used the internal `destroy()`; `close()` is the documented call and was not separately tested.)

**Open point.** If Chromium ever keeps a host page with a `<webview>` in its back/forward cache, going "back" would show a page whose guests were destroyed. I did not check whether such a page can enter that cache.

## 5. Build details

### 5.1 What was run

All commands are kept in `build/REBUILD.sh`; logs in `build/logs/`.

| Step | Command (from `build/build-tools` unless said) | Time | Result |
|---|---|---|---|
| Source download | `build/sync.sh --no-history` (= `gclient sync --with_branch_heads --with_tags -v --no-history`) | 15 min (12:34–12:49) | 33 GB; Electron's patches applied, including the two new Chromium ones (`sync-2.log`) |
| Build settings + SDK | `node src/e init se54314 --root=… -i testing --remote-build none --use-https --force` | 2 min | Downloaded Electron's copy of the macOS 26.5 SDK |
| Build | `node src/e build` (ninja, 46,401 steps, 12 at a time) | 4 h 24 min wall clock (12:49–17:13), including two restarts | `out/Testing/Electron.app`, 568 MB, Electron 46.0.0-nightly.20260924 / Chromium 155.0.8046.0 / arm64, ad-hoc signed |

Build type: Electron's "testing" settings (optimised, not a debug build, internal self-checks on). `args.gn` is two lines: `import("//electron/build/args/testing.gn")` and `mac_sdk_path = "//out/Testing/xcode_links/electron/MacOSX26.5.sdk"`.

Why 4 h 24 min: the first 12 minutes ran at 7 parallel jobs (the original "keep the Mac usable" instruction) before the switch to all cores; other work on this Mac (test runs of other sessions and a virtual machine) took a share of the processor for long stretches; and the build is local only (5.2).

Disk: 47 GB for the checkout and build output (33 GB source, 14 GB output), 1.7 GB for the build tooling and SDK, 0.6 GB for the copied app, 0.1 GB for patches and evidence. Much less than my first estimate of 150–200 GB, because the download skipped history.

### 5.2 Speed options you asked about

| Option | Outcome |
|---|---|
| No git history | Used (`--no-history`). Download took 15 minutes |
| Higher sync parallelism, skipping Android / iOS / Windows / Linux parts | Not applied: the sync was already finished when the request arrived. Electron's settings already skip the other platforms' parts on a Mac |
| Electron's remote build cache | **Not available without a sign-in we do not have.** Electron's tooling defaults to it (`--remote-build siso`, falling back to "cache-only"), but every use goes through `e d rbe login` – a GitHub sign-in through Electron's own helper program, and the rights depend on the account. I did not sign in with your account on my own. If you want to try it for a next build, that sign-in is the step to do; whether an outside contributor gets cache access I could not confirm from the tooling's documentation |
| All cores | Used from 13:01 (`ninja -j 12`) |
| Early proof of fix 3 from a smaller target | Not possible – Electron's scripts are baked into the main program, which needs the whole build |

### 5.3 Overrides and things that had to be worked around

| # | What | Why | How |
|---|---|---|---|
| 1 | **SDK: built against macOS 26.5 SDK, not Xcode 27.3's own 27.3 SDK** | Chromium 155 is written for the 26.5 SDK (`build/config/mac/mac_sdk.gni`: `mac_sdk_official_version = "26.5"`) | Build setting `mac_sdk_path`, which Electron's tooling sets by itself after downloading that SDK. This is Electron's normal way, not a special override |
| 2 | **Xcode 27.3 instead of the expected 26.6** | It is what is installed | **No override needed.** Chromium 155 already knows Xcode 27 (its files mention "Xcode 27+"), the exact-version check applies only to Google's official branded builds, the minimum SDK is 15, and Electron's tooling only asks for Xcode newer than 14. Xcode supplies helper tools (`ibtool`, `actool`, `metal`); the compiler is Chromium's own |
| 3 | **Checkout moved out of the Erfana folder** to `/Users/marcinobel/Projects/erfana-electron-build/electron-src`, with a link left at `build/electron-src` | With the checkout inside `/Users/marcinobel/Projects/erfana/`, the build failed (`build-2.log`, step `//ui/webui/resources/tools/eslint:build_ts`). Chromium's TypeScript steps look for packages by walking up the folder tree; from inside the Erfana folder they reach Erfana's own `node_modules/` and pick up Erfana's packages (`@types/estree`, `typescript`, `@typescript-eslint/*`, `undici-types`) – first a type clash, then Chromium's check "Undeclared dependencies to definition files". Not path length, not spaces. A stub package cured the first error but not the second, and 576 build steps use the same script, so I moved the checkout: same disk, instant, nothing rebuilt | `mv`, then `ln -s`, then the `root` path in `build/build-tools/configs/evm.se54314.json` |
| 4 | Type correction in fix 3 | Electron's type check failed (`build-3.log`): the new internal event had no type entry | One overload added to `typings/internal-electron.d.ts`; `as any` removed |

**If the checkout is moved back into the project folder:** the finished app keeps working and so do the already-built parts, but any later rebuild that re-runs a TypeScript step will fail as in row 3, unless Erfana's `node_modules` is out of reach of the checkout. Changing only C++ files or Electron's `lib/` scripts does not re-run those Chromium steps (inferred from how the build is wired, not tested). The stored paths to update after a move: the `build/electron-src` link, `root` and `CHROMIUM_BUILDTOOLS_PATH` in `build/build-tools/configs/evm.se54314.json`, and one run of `node src/e build --gen only`.

### 5.4 The one re-test still to do

With the screen unlocked and nothing else needed from you but to leave the window alone for 10 seconds:

```
/Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314/fixes/retest/run.sh k3 k4
```

Set `APP=/Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314/run/darwin_arm64-patched/Electron.app` in front of it to use the copy inside the project.

## 6. Draft comment for PR #54314 (not posted)

> Tested d2ebbd3 (46.0.0-nightly.20260924, Chromium 155.0.8046.0) on macOS arm64 with a small sandboxed host app, first the CI build, then a local testing build with the three changes below. Most things work well – overlays over a live guest, resize in step with the host, session via `will-attach-webview`, 100+ debugger-attached teardown cycles without a crash. Three behaviour differences from the current `<webview>` (Electron 44.9.3 as baseline), each with a cause and a patch that I **built and verified locally** (testing build, DCHECKs on, Xcode 27.3 with the macOS 26.5 SDK). Not yet covered: the spec suite, two `<webview>`s side by side for the focus change, and other platforms.
>
> **1. CSS transforms on the `<webview>` resize the guest.** With `transform: scale(0.5)` on an 800×500 `<webview>` the guest gets `innerWidth` 400 plus a resize event and is then drawn at half size again, covering a quarter of the box. Rotation resizes it too (10° → 875×631, the rotated bounding box); `translate` does not. Cause: `SurfaceEmbedWebPlugin::SynchronizeVisualProperties` uses `last_window_rect_.size()` as `local_frame_size`, and with `AvoidEmbeddedContentViewLocation` that rect is `LocalToAbsoluteRect(...)`, i.e. the transformed bounding box, while `WebPluginContainerImpl::Paint` gives the layer the untransformed `Size()`. Fix: expose the untransformed size on `WebPluginContainer` and use it for `local_frame_size` (as `RemoteFrame` does). Verified: `innerWidth` stays 800 with no resize event at 0.5 / 0.75 / 1.5 and under `scaleX` and `rotate`, pixel-exact edges, hit testing correct. This is a Chromium bug; other Surface Embed users would see it as well. Follow-up not covered: `compositing_scale_factor` is ignored for the guest (top-most main frame), so scale > 1 is upsampled.
>
> **2. Script cannot take focus back from the guest.** Once the guest has keyboard focus, `hostInput.focus()` (or `webview.blur()`) updates `document.activeElement` in the embedder but key events keep going to the guest. Mouse click and Tab work. Cause: `SurfaceEmbedHost::OnEmbedElementFocused(false, …)` is a no-op (`TODO(crbug.com/508638062)`), and since the embedder has a single frame that is already the focused frame, nothing else tells the browser. Fix: on a non-page blur with no pending `RequestFocusOnEmbedElement`, make the parent WebContents the focused one if the child contains focus. Verified: after `hostInput.focus()`, after `webview.blur()`, after blurring the inner `<embed>`, and after `win.webContents.focus()` + `hostInput.focus()`, typed keys reach the host input and not the guest. One thing I noticed: right after a plain `hostInput.focus()` the guest's `document.hasFocus()` still reported `true` although keys went to the host.
>
> **3. Guests outlive an embedder reload/navigation.** After `embedder.reload()` the old guest keeps running unless the new document happens to create a `<webview>` with the same element instance id (2 of 4 leaked in my run). `guest-view-manager` destroys guests on element disconnect and on embedder `will-destroy` only; a navigation triggers neither now that the embedder's frame tree no longer owns the guest. Fix: emit an internal event from `WebContents::DidFinishNavigation` for every committed cross-document navigation and destroy the guests of the replaced document (and all guests on `render-process-gone`); two spec tests included (not run yet). Verified: 4 of 4 old guests destroyed after 4 reloads, none left.
>
> Happy to share the patches (two `patches/chromium/*.patch` files and a small `lib/` + `shell/` + `typings/` change) and the test app.

## 7. What I changed on the machine

**Inside the project** (all under `.local/downloads/electron-surface-embed-pr54314/`, git-ignored): `fixes/` (patches, `retest/`, `v1-before-build/`), `probe-app-fixed/`, `build/` (tooling clone with its settings and the 26.5 SDK, `REBUILD.sh`, `sync.sh`, `args.gn`, logs, the `electron-src` link, the older `electron-fixes/` copy), `run/darwin_arm64-patched/` (copy of the built app), `source/chromium-src/`. In the Erfana repo itself: only this file.

**Outside the project folder – everything my work created or uses there:**

| Path | What | Size |
|---|---|---|
| `/Users/marcinobel/Projects/erfana-electron-build/electron-src/` | The source checkout and build output (reason: section 5.3 row 3). `.gclient` and `.gclient_entries` sit at its top | 47 GB |
| `~/.yarn/berry/` | Package cache of the yarn tool, written when the build tooling was installed in the first session | 447 MB |
| `~/.gsutil/tracker-files/` | Empty folder made by Google's download tool during the sync | 0 |
| `~/Library/Caches/com.apple.dt.xcodebuild/` | Xcode's own cache, touched when the build asks Xcode for its version | small |
| `~/Library/Caches/go-build/` | Changed at the time the build started; I did not confirm that the build wrote it (another session may have) | 129 MB |

Looked for and **not found**: `~/.electron_build_tools`, `~/.git_cache` (named in the settings file but never used – the sync did not go through the tooling's cached path), `~/.electron-gyp`, `~/Library/Caches/vpython-root*`, a CIPD cache folder in the home folder. No environment files were created or read. One git setting was added, local to the Electron checkout only (`merge.patches-list.*`, added by the tooling). No global git or shell settings were changed.

**Nothing was deleted or cleaned**, except the one empty leftover folder from the interrupted first sync (`_gclient_src_7zy_hjd0`, as instructed) and a two-file stub I had created myself for the experiment in 5.3 (`build/node_modules/estree/`).

**Processes:** I stopped only my own build once (to restart it at full speed), by its process ID with an interrupt signal. Test runs of the patched app opened windows for a few seconds each and exited on their own.

**Network:** Chromium and Electron sources from their public servers; Electron's SDK and build profiles from Electron's public download server; the test app loaded `https://example.com/` and `https://www.bbc.com/`. Nothing was posted anywhere; no sign-in was made.

**Patch headers** carry the name and email from this machine's git settings as the author of the two Chromium patch files; change them before sharing if you prefer another identity.

## 8. Fixes 4 and 5 (2026-12-17, 18:07–19:30)

### 8.1 Build

Both patches applied with `git apply` from the Chromium `src` root (`git status` before/after: `build/logs/apply-4-5.log`; no `gclient sync`, no clean). Incremental builds of `electron` (`node src/e build -k0`, all cores): `build-5.log` (1,092 steps, ~20 min, **no compile errors**), then two short rebuilds for the fix 5 corrections (`build-6-fix5b.log`, `build-7-fix5c.log`; a temporary debug-logging build `build-5-debug.log` was reverted). Test sources compiled alone (`build-8`/`build-9-test-objects.log`): each needed one compile fix. Full test binaries not linked: `blink_unittests` 3,486 and `content_browsertests` 3,278 build steps, ≈2 h each here (a virtual machine of another session was using ~4 cores) – skipped.

Copy of the app: `run/darwin_arm64-patched-v2/Electron.app` (569 MB; 46.0.0-nightly.20260924, Chromium 155.0.8046.0, ad-hoc signed). Zip: `run/darwin_arm64-patched-v2/electron-pr54314-erfana-fixes-1-5-macos-arm64.zip`, 194.5 MB, sha256 `a2291311851ae0fbd9a73f92a459e06b828fdc9a45aad9487c835d17535a7bfa`; also a release asset on `qodeca/erfana-electron` (tag `pr54314-erfana-fixes-1-5-macos-arm64`).

### 8.2 Changes made to the patches

| Patch | Change | Found by |
|---|---|---|
| Fix 4 | Test file: `GC_PLUGIN_IGNORE` on three raw pointers in a test struct (+6 lines). Product code unchanged | Compiling the test |
| Fix 5 | Host losing focus no longer cancels the page's touch (`CancelTouchForView`, +2/−2 in `render_widget_host_impl.cc`) | Probe: click on host, then tap in page → `touchend` lost, next tap crashed (`input_handler.cc:2690`). Confirmed with temporary logging |
| Fix 5 | Gesture recogniser re-created when one of several tabs leaves device mode | Probe: renderer self-check `scrollable_area.cc:916` when tab B leaves while A stays |
| Fix 5 | Test helper subclass for the protected `set_agent_host_can_close()` | Compiling the test (protected in 155, 160 and 162) |

All copies updated (155 patch, 160 patch, Electron-format patch, `src/`, port series); the first fix 5 version is kept in `fixes/5-touch-emulation-scope/v1-before-build/`.

### 8.3 Results

**Fix 4** (`fixes/4-select-outline-layer/measure/out/`; table per scenario in its README § 12). Screen locked → in-app captures only (`capturePage`, every compositor frame); real-screen proof pending.

| | New command | In-page CSS (glued control) | `Overlay.highlightNode` (late control) |
|---|---|---|---|
| Page loaded directly, 9 scenarios | 0 / 1,115 | 0 / 1,115 | 457 / 1,115 |
| Page as `<webview>` guest, 9 scenarios | 0 / 1,103 | 0 / 1,103 | 507 / 1,103 |
| Build without fix 4 (method check) | command refused | 0 / 1,099 | 400 / 1,099 |

**Fix 5** (new probe `fixes/5-touch-emulation-scope/probe/`, Erfana's exact CDP parameters; README § 9).

| Click | Before (fixes 1–3 build) | After |
|---|---|---|
| Host button, normal mouse path | touch | mouse (4 of 4 presets) |
| Host button, CDP `Input.dispatchMouseEvent` | hangs | answers, mouse (4 of 4) |
| Page in Phone/Tablet mode | touch, then renderer crash | touch with full tap, twice per preset (4 of 4) |
| Other page not in device mode | touch | mouse |
| Two tabs: B leaves, A stays / A destroyed | – | A still touch, host and B mouse |

Two caveats: a CDP mouse click sent **into** the emulated page gets its touch but the command never answers (inferred normal Chromium device-mode behaviour, not this patch); and the scrollbar self-check race above (2 of 5 runs at 0.3 s, 0 of 5 at 3 s, never with one tab) – DCHECK builds only.

**Fixes 1–3** (`fixes/retest/run.sh`, all 8 steps exit 0; first run's results kept in `fixes/retest/run-1-fixes1-3/`). Every outcome field matched the first run except normal jitter: panel-resize guest re-layouts 150 → 151, changed pixels under the overlay 1,455 → 1,550, the bbc.com stress run 3,447 → 3,470 commands sent. Check 8 (full keyboard walk) is still invalid on a locked screen, as before.

### 8.4 Port series and backup

Port series updated (`.local/electron-port/`, `PORT-REPORT.md` § "Update 2026-12-17 evening"): branches `erfana/46-x-y` `b2910ee27b`, `erfana/main` `9d9b4d9c1a` (local, not pushed). `port-check origin/46-x-y` **PASS**; `port-check origin/main` **FAIL on the Electron side only** – a new upstream commit (#56291, guest WebContents dispose) conflicts with PR #54314's refactor; needs a person. The Chromium patches all still apply to 162.

### 8.5 Still to do

- With the screen unlocked: `fixes/4-select-outline-layer/measure/run.sh` (real-screen captures) and `fixes/retest/run.sh k3 k4`.
- On a build machine: `blink_unittests` (outline, 13 tests), the protocol test, `content_browsertests` (touch test).
- Fix 5 in Erfana itself (spike branch, `ERFANA_BROWSER_WEBVIEW=1`), the cursor by eye, and a real mouse.
- Decide on the `origin/main` conflict (#56291) when the port moves forward.
