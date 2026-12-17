# Surface Embed `<webview>` on macOS – proof-of-concept test

**Date:** 2026-12-17 · **For:** the owner of Erfana · **Machine:** this Mac (Apple M1 Max, arm64, macOS 26.5.1), one external monitor 3840 × 1440 at **30 Hz**
**Build tested:** Electron CI build of draft PR electron/electron#54314 (`46.0.0-nightly.20260924`, Chromium 155.0.8046.0), artifact `generated_artifacts_darwin_arm64` from run 36056188399
**Baseline for comparison:** official Electron 44.9.3 (Chromium 152), same test app

## 1. Summary in plain words

**What this was.** Electron has a draft change that rebuilds the `<webview>` tag (a web page shown as an element inside the app's own screen) on a new Chromium mechanism called Surface Embed. This is the long-term target in the browser-tab recommendation. I ran its test build on this Mac with a small throwaway app shaped like Erfana's main window, and ran the same app on stock Electron 44.9.3 to have something to compare against.

**Did it work?** Yes, mostly. The test build started without any macOS workaround, Surface Embed was really in use, and 8 of the 12 checks passed. One check failed (scaling the page with CSS), one passed in part and failed in part (keyboard focus), one could only be tested in part (screen reader), and one was not tested (Asian-language typing).

**The three most important findings** (plus one more defect worth knowing)

1. **Menus over a live page and panel resizing work, and resizing is better than today's `<webview>`.** An Erfana-style menu drawn over the page showed on top while the page kept animating, and clicks went to the right place. During a 5-second panel resize the page edge matched the panel edge in every captured frame (0 of 38 screen captures and 0 of 151 internal captures were off). The same test on stock Electron 44.9.3 `<webview>` showed the page one step behind, with its right edge cut off, in 17 of 39 screen captures.
2. **Scaling the page with a CSS transform is broken in this build – this is the Phone/Tablet scale case.** At scale 0.5 the page was re-laid-out at half width *and* drawn at half size, so it filled only a quarter of its box; at 1.5 it was re-laid-out wider, blurry and cut off. Stock Electron 44.9.3 does this correctly. A workaround exists and was tested: scale through the debugging protocol (Chrome DevTools Protocol, the channel Erfana already uses) – the page then keeps its layout and draws at the right size.
3. **The risks listed as possible blockers did not show up.** The per-project profile attaches through the `will-attach-webview` gate (cookie landed in the project profile, not the default one). The main window stayed sandboxed (locked down). Closing a page with the debugger attached did not crash in 56 mixed cycles, nor in 50 cycles of the exact recipe from Electron issue #53819. Erfana's current Content-Security-Policy (the page's rule list for what it may load) works unchanged.

4. **Keyboard focus cannot be pulled back from the page by code.** Once the page has keyboard focus, calling `focus()` on an Erfana field (for example a find bar or command palette opened by a shortcut) leaves the keys going to the page; only a mouse click or Tab moves focus back. Four ways were tried and none worked; all four work on stock Electron 44.9.3. Shortcuts themselves are fine: the main process sees Cmd+F while the page has focus and can keep it from the page.

**Verdict for Erfana.** Surface Embed is a sound long-term target on macOS and nothing here argues against the current plan: build the tab `<webview>`-shaped now, swap the engine later. Two things to carry into that plan: (a) do not rely on CSS transform for Phone/Tablet scale – use the debugging-protocol scale, which works on both engines; (b) today's stock `<webview>` lags one step behind during a panel resize, so the Phase 2 "no gap in any frame" test may fail on stock Electron 44 even though Surface Embed passes it. Three defects are worth reporting on the Electron PR (transform scale; keyboard focus not returning to the host by code; guest page left running after the host page reloads). The first two would have to be fixed upstream or worked around before Erfana could ship on this engine.

**Not proven here:** 60 Hz smoothness (the monitor is 30 Hz), physical key presses and macOS menu shortcuts, VoiceOver, Asian-language typing, Windows and Linux.

## 2. Results for the 12 checks

Status words: PASS, FAIL, PARTIAL (part tested, part not), NOT TESTED. "Guest" means the page inside the `<webview>`; "host" means the app's own window page. "SE" = the Surface Embed test build; "stock" = Electron 44.9.3.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Surface Embed really active | **PASS** | The `<webview>`'s inner element is `<embed type="application/x-chromium-surface-embed" data-content-id="…">`; on stock it is `<iframe>`. `webview.contentWindow` is gone (`undefined`; an object on stock). The guest's `_getSurfaceEmbedToken()` equals the element's `data-content-id`. Host page has 1 frame (2 on stock). Guest runs in its own process. No flag needed – the build switches the feature on itself. Shot: `01-surface-embed-active-screen.png` |
| 2 | Host menu drawn over a live page | **PASS** | Semi-transparent host `<div>` over the animating guest. Screen capture and internal capture both show the overlay tint over the page (pixel 139,182,252 vs page 244,244,244) and the moving box changing under it between two captures 450 ms apart (500 and 1,525 of 5,750 sampled pixels changed). Guest drew 30 frames meanwhile. No extra window or still picture involved. Also over a real site (`https://example.com`). Shots: `02-*.png` |
| 3 | Pointer events | **PASS** | Click on the overlay: overlay got 1 click, guest 0. With `pointer-events:none`: guest got the click on the right button at the right spot (371, 211), overlay 0. Mouse wheel scrolled the guest (0 → 240 px). Click to guest handler: median 32 ms, max 34 ms (stock: 33 / 39) – on a 30 Hz monitor, and this is not click-to-picture time. Caveat for tests: `webContents.sendInputEvent` on the host never reaches the guest (same on stock); use the debugging protocol or the guest's own `webContents` |
| 4 | Panel resize smoothness | **PASS at 30 Hz** (60 Hz not testable here) | 5 s width animation, 300–900 px. SE `<webview>`: host frame time p50 33.3 ms, p95 34.0 ms, max 34.3 ms, 0 dropped of 152; guest drew 152 frames and re-laid-out 151 times; page edge vs panel edge off in **0 of 38** screen captures and **0 of 151** internal captures. Separate native view moved by `setBounds` (today's Erfana approach), same build: p50 33.3, p95 34.0, 0 dropped, 0 of 39 off. Stock `<webview>`: page right edge cut off in **17 of 39** screen captures and 61 of 150 internal captures, 2 dropped frames (max 67.5 ms). Stock native view: 0 of 41 off. Shots: `04-*.png` |
| 5 | Zoom by CSS `transform: scale()` | **FAIL** | Box 800 × 500. Guest width reported by the page changed with the scale: 800 → 400 (0.5), 600 (0.75), 1200 (1.5), with a resize event each time – so the page re-lays-out. The picture is then scaled again: at 0.5 it covers 200 px of a 400 px box; at 0.75, 450 of 600 px; at 1.5 it is blurry and cut off. Clicks still landed on the element drawn under the pointer. Same result with the transform on the `<webview>` itself; even a rotation resizes the guest (10° → 875 × 631), a pure move (`translate`) does not – the guest is sized to the transformed outline of its box. Stock 44.9.3: width stays 800, 0 resize events, exact pixels, all clicks right. **Workarounds tested on SE:** (a) debugging-protocol scale (`Emulation.setDeviceMetricsOverride` with `scale`, element sized to the scaled size): width stays 800, 0 resize events, exact pixels, clicks right – works; (b) `setZoomFactor` plus resizing: layout stays 800 but the page sees a different pixel ratio and 1 resize event; (c) CSS `zoom`: re-layout, not a scale. Shots: `05-*.png` |
| 6 | Per-project profile through the attach gate | **PASS** | Gate sets `webPreferences.session = session.fromPath(…)`. Guest's session is that session, not the default. Cookie set in the guest: 1 in the project session, 0 in the default; the `Cookies` file in the profile folder contains it. A `<webview>` with hostile attributes (`preload`, `nodeintegration`, `partition="persist:evil"`, `webpreferences="sandbox=no…"`) still got the project session, no preload, sandbox on. A `file:///etc/hosts` source was refused (no guest created). Main window stayed `sandbox: true`, `contextIsolation: true`. Note: the profile folder must be under Electron's own data folder (`sessionData`) – outside it the cookie file cannot be written ("Unable to open Cookie DB"). Erfana already follows this rule |
| 7 | Debugger crash on close (#53819) | **PASS** | Debugger attached and never detached, a command still running at teardown. 56 cycles across 7 ways to close (remove element, navigate then remove, `close()`, change `src` then remove, `window.close()` in the page, remove while loading, hide then remove): all guests destroyed, no process crash. Then the issue's own recipe: debugger attached from creation, a command every 20 ms (3,525 sent), re-mounting `https://www.bbc.com/` every 1.5 s, 50 times: no crash. Stock 44.9.3 also passed the 56 cycles, so this shows "no crash", not "Surface Embed fixed it"; the issue was closed upstream on 2026-09-15. **Defect found:** after the host page reloads, the old guest stays alive on SE (2 left running after 4 reloads); stock destroys it |
| 8 | Keyboard focus | **PARTIAL – one FAIL inside** | Run as the front app (launched with `open`; front process = the test app). **Works:** click into the guest's text field → guest has focus, typed text arrives there. Tab and Shift+Tab, 10 steps each way, walk host field → guest field → drop-down → button → link → host button and back. Cmd+F while the guest has focus: the main process sees it on the guest's `before-input-event` and can swallow it so the page never gets it (same as stock); the host page's own key listener does not see it (same as stock). **Fails:** moving focus back to a host field by code. After the guest has focus, `hostInput.focus()` sets the host's active element but the guest still reports focus and typed text lands in the guest (host field got "", guest got "ab"). Also tried `webview.blur()` first, blurring the inner element first, and `win.webContents.focus()` from the main process – none worked. A mouse click on the host field works. On stock 44.9.3 all five ways work. **Not tested:** physical key presses and macOS menu shortcuts (synthetic keys cannot trigger a menu shortcut) |
| 9 | `display:none` behaviour | **PASS** | The guest is **not** destroyed. Same guest afterwards, its script state, text-field content and scroll position kept, no reload. While hidden the page is told it is hidden and stops drawing (0 frames, timers once a second). Same for `display:none` on a parent and for `visibility:hidden`. Moved off-screen or sized to zero, the page keeps running at full rate. Removing the element from the page does destroy the guest (same as stock). Shots: `09-*.png` |
| 10 | Host Content-Security-Policy | **PASS** | Erfana's current policy works unchanged (`default-src 'self'` covers the new requirement). The guest is blocked only by `object-src 'none'`, or `default-src 'none'` with no `object-src` – error text: "Loading plugin data from '' violates … object-src 'none'". Adding `object-src 'self'` fixes both. `frame-src 'none'` and `child-src 'none'` no longer matter. Shots: `10-*.png` |
| 11 | Accessibility | **PARTIAL** | Chromium's own accessibility tree for the host window (read in-process from `chrome://accessibility`) contains the guest's content under the embed node: 91 guest lines (heading, text field, drop-down, button, link, paragraphs) among 179. Same on stock. The macOS-level tree was **not tested**: macOS refused the query ("osascript is not allowed assistive access", -1728). VoiceOver was not run |
| 12 | IME (Asian-language typing) | **NOT TESTED** | I cannot drive an input method from a script on this machine |

Extra observations

- A native drop-down (`<select>`) inside the guest opens at the right place (`14-select-popup-screen.png`).
- A real site (`https://example.com`) loads in the guest (`13-https-example-com-screen.png`).

## 3. What this means against the Phase 2 pass/fail list

| Criterion (from the recommendation) | Surface Embed build | Stock 44.9.3 `<webview>` |
|---|---|---|
| No gap between page and panel in any frame of a 5 s drag | Met at 30 Hz (0 of 38) | Not met – page edge cut off in 17 of 39 captures |
| Menu draws over a live page, no still picture | Met | Not measured here |
| Scaling never re-lays-out the page | **Not met** with CSS transform; met with the debugging-protocol scale | Met with CSS transform |
| Per-project profile attaches | Met | Not measured here |
| Main window stays sandboxed | Met | Not measured here |
| 50 debugger-attached closes, no crash | Met | Met |
| Code can move keyboard focus from the page to an Erfana field (not on the original list) | **Not met** | Met |

## 4. How it was run

- Download: waited for the existing `gh run download … generated_artifacts_darwin_arm64` to exit; did not re-download. `dist.zip` SHA-256 `df5f0ebafc3a8cdced54a0c420a40f599d2a9cbf7f8bcc13d42d457de58a37db`.
- Unpack: `ditto -x -k builds/darwin_arm64/dist.zip run/darwin_arm64/`
- All paths below are inside `/Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314/` (git-ignored; the folder was moved there from the macOS Downloads folder during the test).
- Test app: `/Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314/probe-app/` (`main.js`, `host.js`, `preload.js`; plain JavaScript, no packages). Main window: `sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: true`, a preload, Erfana's CSP. The guest page is served by a small local HTTP server in the main process.
- Run: `run/darwin_arm64/Electron.app/Contents/MacOS/Electron probe-app --out=<folder> --tag=<name> --checks=<list> --tmp=<folder>`
  - `--checks=1,2,3,6,5,9,10,13` (08:58), `1,2,4,5b` (09:00), `S,11` (09:03), `AXP` (09:04), `7 --cycles=56`, `7b`, `7c --cycles=50 --heavy-site=https://www.bbc.com/ --allow-host=www.bbc.com`, `5c`
  - Keyboard checks, as the front app: `open -n -W -a run/darwin_arm64/Electron.app --args <full path>/probe-app --out=<folder> --tag=<name> --checks=8 …` and `--checks=8b` (09:20)
- Baseline: the same commands with `run/stock-44.9.3/Electron.app` (unpacked from the npm cache zip `~/Library/Caches/electron/…/electron-v44.9.3-darwin-arm64.zip`).
- Clicks and keys were sent through the debugging protocol on the host page (`Input.dispatchMouseEvent`, `Input.dispatchKeyEvent`), which goes through Chromium's normal hit-testing. Screen captures: `screencapture -x -o -l<window id>`; internal captures: `webContents.capturePage()`.
- Raw result files and the accessibility dump: `surface-embed-macos-shots/raw/`.

## 5. What I changed on the machine

- **Quarantine:** nothing removed – the unpacked app had no quarantine flag (only `com.apple.provenance`).
- **Code signing:** nothing changed – the build is already ad-hoc signed and macOS ran it as-is.
- **New folders under `/Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314/`:** `run/darwin_arm64/` (test build), `run/stock-44.9.3/` (baseline), `probe-app/` (test app).
- **Processes stopped:** two of my own runs hung in a side experiment and I stopped them by PID (11100 with a normal kill; 12351 needed `kill -9`). Two `Electron-2026-12-17-0856*.ips` crash reports in `~/Library/Logs/DiagnosticReports/` come from that side experiment being killed mid-shutdown, not from any check.
- **Network:** the test app loaded `https://example.com/` and `https://www.bbc.com/`; I read the public issue electron/electron#53819. No project or personal data was sent.
- **Erfana repo:** only this file and the `surface-embed-macos-shots/` folder were written by me (the downloads folder was moved under `.local/downloads/` by the coordinator). Nothing committed. A few small temporary profile folders named `se-probe-*` remain in `probe-tmp/` and the system temp folder; they are safe to delete.

## 6. Limits

- **30 Hz monitor.** Frame times are 33 ms, so "60 frames a second" could not be checked, and a one-frame lag of the native view (visible at 60 or 120 Hz) may be hidden here. (inferred)
- **Screen captures sample about 8 frames a second** of the resize; the internal captures cover every frame but are the app's own picture, not the screen.
- **The screen locked from about 09:04 to 09:19** (the owner was away). Checks 1–6, 9, 10 and the drop-down ran before that; checks 7 and 11 ran during it and do not depend on focus. Check 8 was re-run after the unlock with the test app as the front app; keyboard results from the locked period were discarded.
- **Synthetic input only.** No physical mouse or keyboard was used. The keyboard runs took the front window for about 10 seconds each.
- **One simple test page** plus two real sites; no video, no heavy scrolling page, no CPU or GPU cost measurement.
- **A test build of a draft** on Chromium 155; the final Electron change may behave differently. macOS only.
- Raw result files were recorded while the folder was still in its old place; the paths inside them were rewritten to the new location.
