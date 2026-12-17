# Surface Embed `<webview>` – fixes for the three macOS defects

**Date:** 2026-12-17 · **For:** the owner of Erfana · **Machine:** this Mac (Apple M1 Max, arm64, macOS 26.5.1)
**Target:** Electron draft PR electron/electron#54314, head `d2ebbd30a541893d96f9ecfa5b9cb26b50bd6745`, Chromium 155.0.8046.0
**Follows:** `surface-embed-macos-test.md` (the test that found the defects)

## 1. Summary in plain words

**What this was.** The macOS test of Electron's new `<webview>` (built on a Chromium mechanism called Surface Embed) found three defects. You asked me to find the cause in the source code, fix them, build a patched Electron and test it again. These fixes are for testing and for offering to the Electron project – not for shipping in Erfana.

**Result in one line.** All three causes are found and all three patches are written, but **the patched Electron was not built**, so two of the three fixes are untested.

| # | Defect | Cause found | Patch written | Tested |
|---|---|---|---|---|
| 1 | Page drawn at the wrong size under CSS `transform: scale()` | Yes – in Chromium | Yes | **No** – needs the build |
| 2 | Code cannot move keyboard focus from the page back to the app | Yes – in Chromium (an open "to do" in their code) | Yes | **No** – needs the build |
| 3 | Old page keeps running after the app window reloads | Yes – in the Electron PR | Yes | **In part** – the same rule, run from the test app on the unpatched build, removed the leak (4 of 4 old pages destroyed, 0 left; before: 2 left) |

**Why there is no build.** Building Electron on a Mac needs the full Xcode app (Apple's developer tools). This Mac has only the smaller "Command Line Tools" package, which lacks tools the build calls (`xcodebuild`, `ibtool`, `actool`, `metal`). Installing Xcode needs your Apple ID and an administrator password, and my session is blocked from using administrator rights. Your instructions said to stop and report in this case, so I did not start the roughly 100 GB source download.

**What "not tested" means for you.** Patches 1 and 2 have not been compiled. I checked that they apply cleanly to the exact Chromium 155 files and I read the surrounding code with care, but a compile error or a behaviour surprise is still possible. Treat them as a well-argued proposal, not as a proven fix.

**What you can use today.** Defect 3 has a workaround that needs no patched Electron: about ten lines in the app's main process (section 4.3). It was tested on the unpatched test build.

**Decision needed from you.** Whether to install Xcode so the build and re-test can run (section 5 lists what is needed and the commands that follow). Expect roughly 5–10 hours of machine time and 150–200 GB of disk (my estimate, not measured).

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
| Electron checkout with the changes applied (not committed) | `build/electron-fixes/` |
| Chromium 155 source files I read (part of the tarball, 966 MB) | `source/chromium-src/` |
| Electron's build tooling (cloned, not installed) | `build/build-tools/` |

Patches 1 and 2 each add one line to the same list file (`patches/chromium/.patches`), so applying both one after the other needs that one line merged by hand. `combined.patch` avoids this.

## 3. How the fixes were checked (and what was not)

| Check | Result |
|---|---|
| `git apply --check` of each of the four patches on the PR head checkout (`source/electron`) | All four apply |
| The two Chromium patches applied to the real Chromium 155.0.8046.0 files, on top of the PR's own Chromium patch | Both apply; result identical to my edited files |
| Only one class implements each of the two interfaces I extended (so no other code has to change) | Confirmed in the folders I unpacked (`content`, `components/surface_embed`, `third_party/blink`, `extensions`, part of `chrome`); the `pdf` folder was not unpacked – **unverified there** |
| TypeScript syntax of the changed Electron file | No syntax errors (types not checked – Electron's packages are not installed) |
| Compile of the C++ changes | **Not done** |
| Behaviour of fixes 1 and 2 | **Not tested** |
| Behaviour of fix 3 | Rule tested through a stand-in in the test app (section 4.3); the patch itself **not tested** |
| Regression run of the other checks (overlay, resize, profile, CSP, `display:none`, debugger cycles) on a patched build | **Not done** – no build |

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

**Expected result (not tested).** Guest width stays 800 at every scale, no resize events, picture fills the scaled box, clicks land right.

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

**Expected result (not tested).** `hostInput.focus()`, and `webview.blur()`, while the guest has focus move the keys to the host. Click and Tab keep working as before. `win.webContents.focus()` alone still will not move focus – the app has to focus a host element.

**Risk.** Focus code is easy to get subtly wrong. This is the patch I would most want to see run before trusting it – in particular with two `<webview>`s side by side and with switching apps and back.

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

**Test result – the rule, not the patch.** Electron's own scripts are baked into the binary, so the patch cannot run without a build. I ran the same rule from the test app's main process (`probe-app-fixed`, flag `--emulate-fix3=1`) on the unpatched test build:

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

**Nothing was built.** Where it stopped and why:

| Step | Result |
|---|---|
| Disk | 661 GB free – enough |
| Python 3.14.7, Node 24.21.0 | Meet the tooling's minimums (3.9, 22.18) |
| Xcode | **Missing.** `xcodebuild -version` fails: "tool 'xcodebuild' requires Xcode, but active developer directory '/Library/Developer/CommandLineTools' is a command line tools instance" |
| Tools the build needs that only Xcode has | `xcrun -f ibtool`, `actool`, `metal`, `xcodebuild`, `momc` – all "unable to find utility" |
| What Chromium 155 expects | Xcode 26.6 (17F113), macOS 26.5 SDK, plus the Metal toolchain (`build/mac_toolchain.py:36-37`). Chromium's own download of these is for Google staff only |
| What Electron's tooling does | Refuses to build without a working `/usr/bin/xcodebuild` (`build/build-tools/src/utils/sdk.ts`, `ensureViableXCode`) and a working `xcrun metal` (`src/utils/prereqs.ts`). It downloads only the SDK, not Xcode |
| Administrator rights | Blocked for my session (a safety hook rejects `sudo`) |
| The Chromium tarball | Electron's tooling syncs from git and cannot use it for the build; I used it for reading the source (unpacked about 1 GB of it, about a minute per pass) |

Time spent on build work: none beyond these checks. Disk used by this task: about 1.1 GB (`source/chromium-src` 966 MB, `build/` 63 MB, `fixes/` 19 MB).

**To continue, you would need to** (these are steps only you can do):

1. Install Xcode 26.6 or newer from the App Store or developer.apple.com (Apple ID).
2. Run once, with your administrator password: `sudo xcode-select -s /Applications/Xcode.app`, `sudo xcodebuild -license accept`, `xcodebuild -runFirstLaunch`, `xcodebuild -downloadComponent MetalToolchain`.

**Then the build is** (not run – from the tooling's documentation; names may need small adjustment):

```
npm i -g @electron/build-tools
e init se54314 --root=/Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314/build/electron-src -i testing
git -C <root>/src/electron fetch origin pull/54314/head && git -C <root>/src/electron checkout d2ebbd30a541893d96f9ecfa5b9cb26b50bd6745
git -C <root>/src/electron apply /Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314/fixes/combined.patch
e sync      # downloads Chromium and applies Electron's patches, including the two new ones
e build     # several hours on this machine
```

After that the re-test is the commands from section 4 of the first report with `probe-app-fixed` and the new `Electron.app`: checks `5,5b,5c` (scale), `8,8b` (focus, as the front app), `7b` (reload), then `1,2,3,6,9,10`, `4` and `7 --cycles=56` for regression.

## 6. Draft comment for PR #54314 (not posted)

> Tested the CI build of d2ebbd3 (46.0.0-nightly.20260924, Chromium 155.0.8046.0) on macOS arm64 with a small sandboxed host app. Most things work well – overlays over a live guest, resize in step with the host, session via `will-attach-webview`, 100+ debugger-attached teardown cycles without a crash. Three behaviour differences from the current `<webview>` (Electron 44.9.3 as baseline), with what I believe are the causes. Patches are proposals: **1 and 2 are not compiled or run** (no full Xcode on the test machine); the rule in 3 was verified from the app side on the unpatched build.
>
> **1. CSS transforms on the `<webview>` resize the guest.** With `transform: scale(0.5)` on an 800×500 `<webview>` the guest gets `innerWidth` 400 plus a resize event and is then drawn at half size again, covering a quarter of the box. Rotation resizes it too (10° → 875×631, the rotated bounding box); `translate` does not. Cause: `SurfaceEmbedWebPlugin::SynchronizeVisualProperties` uses `last_window_rect_.size()` as `local_frame_size`, and with `AvoidEmbeddedContentViewLocation` that rect is `LocalToAbsoluteRect(...)`, i.e. the transformed bounding box, while `WebPluginContainerImpl::Paint` gives the layer the untransformed `Size()`. Proposed fix: expose the untransformed size on `WebPluginContainer` and use it for `local_frame_size` (as `RemoteFrame` does). This is a Chromium bug; other Surface Embed users would see it as well. Follow-up not covered: `compositing_scale_factor` is ignored for the guest (top-most main frame), so scale > 1 would be upsampled.
>
> **2. Script cannot take focus back from the guest.** Once the guest has keyboard focus, `hostInput.focus()` (or `webview.blur()`) updates `document.activeElement` in the embedder but key events keep going to the guest. Mouse click and Tab work. Cause: `SurfaceEmbedHost::OnEmbedElementFocused(false, …)` is a no-op (`TODO(crbug.com/508638062)`), and since the embedder has a single frame that is already the focused frame, nothing else tells the browser. Proposed fix: on a non-page blur with no pending `RequestFocusOnEmbedElement`, make the parent WebContents the focused one if the child contains focus.
>
> **3. Guests outlive an embedder reload/navigation.** After `embedder.reload()` the old guest keeps running unless the new document happens to create a `<webview>` with the same element instance id (2 of 4 leaked in my run). `guest-view-manager` destroys guests on element disconnect and on embedder `will-destroy` only; a navigation triggers neither now that the embedder's frame tree no longer owns the guest. Proposed fix: emit an internal event from `WebContents::DidFinishNavigation` for every committed cross-document navigation and destroy the guests of the replaced document (and all guests on `render-process-gone`); two spec tests included. Doing the same from the app on `did-frame-navigate` fixed it on the unpatched build (0 of 4 leaked).
>
> Happy to share the patches (two `patches/chromium/*.patch` files and a small `lib/` + `shell/` change) and the test app.

## 7. What I changed on the machine

- **New folders** under the downloads folder: `fixes/`, `probe-app-fixed/`, `build/` (`build-tools` clone and `electron-fixes`, a copy of the PR checkout with the changes, nothing committed), `source/chromium-src/` (part of the tarball unpacked).
- **Erfana repo:** only this file.
- **Not touched:** the original `probe-app/`, `source/electron` (clean), the Linux test files and containers, GitHub (nothing posted), system settings. Nothing installed.
- **Network:** one clone of the public `electron/build-tools` repository.
- **Processes:** two short runs of the test build (about 20 seconds each, a window appeared on screen); both exited on their own. No process was killed.
- **Patch headers** carry the name and email from this machine's git settings as the author of the two Chromium patch files; change them before sharing if you prefer another identity.
