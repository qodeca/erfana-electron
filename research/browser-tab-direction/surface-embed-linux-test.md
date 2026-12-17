# Surface Embed `<webview>` on Linux – proof-of-concept test

**Date:** 2026-12-17 · **For:** the owner of Erfana · **Machine:** this Mac (Apple M1 Max), Linux running in Docker containers on Colima (arm64 virtual machine, 8 cores, 15.6 GB)
**Build tested:** Electron CI build of draft PR electron/electron#54314 (`46.0.0-nightly.20260924`, Chromium 155.0.8046.0), artifact `generated_artifacts_linux_arm64` from run 36056188399
**Baseline for comparison:** official Electron 44.9.3 for Linux arm64 (Chromium 152), same test app, taken read-only from Erfana's own Linux e2e Docker volume
**Companion report:** [macOS test](surface-embed-macos-test.md) – same test app, same checks

## 1. Summary in plain words

**What this was.** Electron has a draft change that rebuilds the `<webview>` tag (a web page shown as an element inside the app's own screen) on a new Chromium mechanism called Surface Embed. A parallel session tested its build on macOS. I copied that test app, adapted it for Linux, and ran the same 12 checks in a Linux container – first on X11 (the classic Linux display system) and then on Wayland (the newer one, where Erfana's current Select outline windows fail).

**Did it work?** Yes, on both X11 and Wayland, with the same results on each. Surface Embed was really in use, 9 of the 12 checks passed, one failed (scaling the page with CSS – the same failure as on macOS), one passed in part (keyboard – a new focus defect), and one was tested only with made-up input (Asian-language typing). No crash of the page or the app in any check. The x64 build could not be run on this Mac (the emulator crashed – see section 2).

**The three most important findings**

1. **Wayland works exactly like X11 – menus over a live page need no extra windows.** An Erfana-style menu drawn over the page showed on top while the page kept animating, real mouse clicks went to the menu or the page as expected, and a native drop-down inside the page opened in the right place. This is the case where today's Erfana needs see-through helper windows that do not work on Wayland.
2. **During a panel resize the page never left the panel edge – and the separate native view (today's Erfana approach) did.** At 60 frames a second, in a 5-second resize: `<webview>` on Surface Embed was off in **0 of 355** screen captures on X11 and **0 of 566** on Wayland. The native view moved by `setBounds` was off in **283 of 381** captures on X11 and **382 of 411** on Wayland (a visible strip up to 16 px wide). macOS could not show this because its monitor ran at 30 Hz.
3. **One new defect, Linux-confirmed: the app cannot take the keyboard back from the page by script.** When the page has keyboard focus and Erfana's own screen calls `focus()` on one of its fields, the typed keys still go to the page. Stock Electron 44.9.3 on Linux does this correctly. A real mouse click or the Tab key do move focus correctly. Two workarounds worked: the main process sends a synthetic click to Erfana's screen first, or the page element is hidden for a moment. This matters for anything like "press a shortcut, the address bar or a dialog gets focus".

**Verdict for Erfana.** Linux gives no reason to change the plan: build the tab `<webview>`-shaped now, swap to Surface Embed when Electron ships it. Linux adds the strongest evidence so far for the plan (finding 2, and Wayland working without special cases). Carry three defects into the plan and into the report on the Electron PR: CSS transform scale (use the debugging-protocol scale instead), the keyboard-focus hand-back, and the old page left running after Erfana's screen reloads.

**Differences from macOS**

| Topic | macOS | Linux (X11 and Wayland) |
|---|---|---|
| Frame rate of the test | 30 Hz monitor | 60 Hz (virtual screen) – so the "no gap at 60 frames a second" criterion could be checked, and passed |
| Native view moved by `setBounds` | Looked fine (0 of 39 off) | Clearly behind the panel (283 of 381, 382 of 411) |
| Stock 44.9.3 `<webview>` during resize | Page edge cut off in 17 of 39 captures | Edge correct (0 of 464), but the app's frame rate fell to 30 a second while captured |
| Keyboard | Synthetic keys only; window not in front for part of it | Real key presses and mouse clicks through the display server; window in front |
| Host `focus()` while the page has focus | Keys went to the host field (window was not in front) | **Keys stay in the page** on the test build; correct on stock |
| Shortcut (Ctrl/Cmd+F) while the page has focus | Not settled | Settled: the key goes to the page; a menu shortcut still fires; the main process can catch it first |
| Operating-system accessibility tree | Not tested (macOS refused the query) | **Tested and passed** – the page's content is in the Linux accessibility tree (AT-SPI) |
| Graphics | Real GPU | No GPU – everything drawn by the CPU |

**Not proven here:** behaviour with a real GPU and a real monitor, a real Wayland desktop (GNOME or KDE – only the weston reference compositor was used), fractional display scaling, a real screen reader (Orca), real Asian-language input methods, the operating-system sandbox (switched off inside Docker), x64.

## 2. Results per platform variant

Status words: PASS, FAIL, PARTIAL (part passed, part failed or not tested), NOT TESTED. "Guest" means the page inside the `<webview>`; "host" means the app's own window page. "SE" = the Surface Embed test build; "stock" = Electron 44.9.3.

| # | Check | arm64 X11 | arm64 Wayland | x64 |
|---|---|---|---|---|
| 1 | Surface Embed really active | PASS | PASS | NOT TESTED |
| 2 | Host menu over a live page | PASS | PASS | NOT TESTED |
| 3 | Pointer events | PASS | PASS | NOT TESTED |
| 4 | Panel resize smoothness | PASS | PASS | NOT TESTED |
| 5 | Zoom by CSS `transform: scale()` | FAIL (workaround works) | FAIL (workaround works) | NOT TESTED |
| 6 | Per-project profile through the attach gate | PASS | PASS | NOT TESTED |
| 7 | Debugger attached, 50+ close/navigate cycles | PASS | PASS | NOT TESTED |
| 8 | Keyboard focus | PARTIAL – focus hand-back defect | PARTIAL – same defect | NOT TESTED |
| 9 | `display:none` behaviour | PASS | PASS | NOT TESTED |
| 10 | Host Content-Security-Policy | PASS | PASS | NOT TESTED |
| 11 | Accessibility tree (AT-SPI) | PASS | PASS | NOT TESTED |
| 12 | IME (Asian-language typing) | PARTIAL – synthetic only | PARTIAL – synthetic only | NOT TESTED |

**x64: NOT TESTED.** I tried once arm64 had passed. This Mac runs x64 Linux only through an emulator (QEMU, inside Colima), and the x64 build crashed in the emulator at start-up, before any window opened: a memory fault while building the font cache, then the emulator's own error `Assertion failed: p_rcu_reader->depth != 0 (/qemu/include/qemu/rcu.h…)`. A second try with safer flags (`--disable-gpu --no-zygote`) crashed the same way. That is the emulator failing, not a finding about the build. Apple's faster translator (Rosetta) would need a Colima settings change and a restart that stops the owner's other containers, so I did not do it. The x64 build is downloaded and unpacked (`run/linux_x64/`, `dist.zip` SHA-256 `bb63ab8992bd3f41f28416429dbae1dc19ce53c31a5a04ebb24cd87cd001f93d`) and can be run later on a real x64 Linux machine or CI runner with the same scripts.

### Evidence for each check

Numbers are X11 first, Wayland second, unless they are the same. Screenshots are in `surface-embed-linux-shots/`, raw result files in `surface-embed-linux-shots/raw/`.

| # | Evidence |
|---|---|
| 1 | The `<webview>`'s inner element is `<embed type="application/x-chromium-surface-embed" data-content-id="…">` (on stock Linux it is `<iframe>`). `webview.contentWindow` is `undefined`. The guest's `_getSurfaceEmbedToken()` equals the element's `data-content-id`. Host page has 1 frame. Guest runs in its own process. No flag passed. Both the internal capture and the screen capture show the guest's marker stripe (pixel 255,0,255). Shots: `x11-01-…`, `wayland-01-…` |
| 2 | Semi-transparent host `<div>` over the animating guest. Screen capture: overlay tint over the page is 122,182,250 (page 244,244,244 – exactly the expected blend), and 1,500 (Wayland 1,525) of 5,750 sampled pixels under the overlay changed between two captures 450 ms apart. Guest drew 39 (38) frames meanwhile. Also over `https://example.com`. No extra window, no still picture. Shots: `x11-02-…`, `wayland-02-…`, `x11-13-…` |
| 3 | **Real mouse** (X pointer; on Wayland passed on by the compositor): click on the overlay – overlay 1, guest 0. With `pointer-events:none` – guest got the click on the right button at (407, 211), expected (407.2, 210.5); overlay 0. Mouse wheel scrolled the guest (0 → 360 px). Same results with clicks sent through the debugging protocol. Click to guest handler through the debugging protocol: median 15 ms, max 24 ms (20 ms). As on macOS, `webContents.sendInputEvent` on the host does not reach the guest |
| 4 | 5 s width animation 300–900 px at 60 frames a second. **SE `<webview>`:** host frame time p50 16.7 ms, p95 16.8 ms, max 16.8 ms (Wayland 19.4), 0 dropped of 302; guest drew 301 frames and re-laid-out 291 times; page edge vs panel edge off in **0 of 355** screen captures (Wayland **0 of 566**) and 0 of 301 (303) internal captures. **Native view moved by `setBounds`, same build:** same frame times, but off in **283 of 381** screen captures, page edge clipped in 180 (Wayland **382 of 411**, a strip of up to 16 px in 188). **Stock `<webview>` (X11):** 0 of 464 off, but the host frame rate fell to 30 a second while being captured (p50 33.3 ms) and 1 frame dropped without capture. **Stock native view (X11):** 13 of 329 off, gap up to 15 px. Shots: `x11-04-…`, `wayland-04-…` |
| 5 | Same failure as macOS. Box 800 × 500: the guest's own width follows the scale – 400 (at 0.5), 600 (0.75), 1,200 (1.5), one resize event each – and the picture is then scaled again, so at 0.5 nothing of the page reaches the expected right edge and at 1.5 the right edge is cut off. At 0.5 two of four test clicks missed their target. Stock on Linux: width stays 800, 0 resize events, exact pixels, all clicks right. **Workaround confirmed on Linux:** debugging-protocol scale (`Emulation.setDeviceMetricsOverride` with `scale`) – width stays 800, 0 resize events, right edge exactly where expected (399 and 1,199), all clicks right. `setZoomFactor` plus resize also keeps the layout width but changes the page's pixel ratio. Shots: `x11-05-…`, `wayland-05-…` |
| 6 | Guest session is the `session.fromPath(…)` session, not the default. Cookie set in the guest: 1 in the project session, 0 in the default; the `Cookies` file in the profile folder contains it. A `<webview>` with hostile attributes (`preload`, `nodeintegration`, `partition="persist:evil"`, `webpreferences="sandbox=no…"`) still got the project session, no preload, `sandbox: true`. A `file:///etc/hosts` source was refused (no guest created). Main window stayed `sandbox: true`, `contextIsolation: true` |
| 7 | Debugger attached and never detached, a command still running at teardown: 56 cycles across 7 ways to close, all guests destroyed, no process-gone event (X11 and Wayland). The issue's own recipe (#53819): debugger attached from creation, 3,651 commands at 20 ms intervals, `https://www.bbc.com/` re-mounted every 1.5 s, 50 times: no crash (X11). **Defect, same as macOS:** after the host page reloads, the old guest keeps running (3 left after 4 reloads); stock destroys it (0 left) |
| 8 | **Real key presses.** After a real click into the guest's text field, typed text arrived there and the host page saw none of the keys. **Ctrl+F while the guest has focus:** the key goes to the guest; the guest's `before-input-event` fires in the main process, the host's does not; an application-menu shortcut (`CmdOrCtrl+F`) still fires; the main process can swallow the key in the guest's `before-input-event` before the page sees it. Same on stock. **Tab order:** host button → host field → guest field → drop-down → button → link → host button, and back with Shift+Tab. **Defect:** with the guest focused, host script `element.focus()` changes the host's active element, but typed keys still land in the guest (`"ab"` in the guest field, host field empty). Stock: keys land in the host field. Tried without success: `webview.blur()`, `window.focus()`, `webContents.focus()` before or after, blurring the inner `<embed>`, `inert`, `visibility:hidden` for a moment, re-focusing the OS window. **Worked:** a real click on the host; a synthetic click from the main process (`webContents.sendInputEvent`) on the host page, then `focus()`; `display:none` on the `<webview>` for a moment, then `focus()`. `webview.focus()` (host to guest) works |
| 9 | Same as macOS: the guest is **not** destroyed by `display:none` (on itself or a parent) or `visibility:hidden`. Same guest afterwards, script state, field text and scroll position kept, no reload. While hidden the page is told it is hidden and stops drawing (0 frames, timers once a second). Off-screen or zero-sized, it keeps running at full rate. Removing the element from the page destroys the guest (same as stock). Shots: `x11-09-…` |
| 10 | Same as macOS: Erfana's current policy works unchanged. The guest is blocked only by `object-src 'none'`, or by `default-src 'none'` with no `object-src` ("Loading plugin data from '' violates … object-src 'none'"). `object-src 'self'` fixes both. `frame-src 'none'` and `child-src 'none'` do not matter. Shots: `x11-10-…` |
| 11 | With the desktop's accessibility switch on (the setting a screen reader turns on) and after `app.setAccessibilitySupportEnabled(true)`, the Linux accessibility tree read from outside the app (AT-SPI, through `python3` and `gi.repository.Atspi`) shows the guest under the host: `frame "SE probe host"` → `document web` → … → `embedded` → `document web "SE probe guest"` → heading, text field, drop-down with its items, button, link, paragraphs. 88 guest items, 6 host items, on X11 and on Wayland. Chromium's in-process dump (`chrome://accessibility`) agrees: 91 guest lines of 179. Before the app call, AT-SPI showed only the window frame. Trees: `raw/x11-atspi-tree.txt`, `raw/wayland-atspi-tree.txt` |
| 12 | Only a synthetic composition through the debugging protocol (`Input.imeSetComposition` then `Input.insertText`), sent to the host page while the guest field had focus: the guest received `compositionstart`, three `compositionupdate` (に, にほん, 日本) and `compositionend`, and the field held 日本. Same when sent to the guest directly. No real input method (ibus, fcitx) and no candidate window was involved – that part is NOT TESTED |

Extra observations

- A native drop-down (`<select>`) inside the guest opens at the right place on X11 and on Wayland (`x11-14-…`, `wayland-14-…`).
- **Wayland crash unrelated to Surface Embed (inferred):** when the window was full-screen under the kiosk compositor shell and the app then added a menu bar, the test build aborted with a Wayland protocol error ("xdg_surface geometry (1400 x 928) is larger than the configured fullscreen state (1400 x 900)"). With a normal floating window the same step worked and the menu shortcut fired. Not compared with stock.
- The page-inside-the-app works on Wayland without knowing the window's screen position – the thing Erfana's helper windows need and Wayland does not give.

## 3. What this means against the Phase 2 pass/fail list

| Criterion (from the recommendation) | SE build on Linux | Stock 44.9.3 `<webview>` on Linux |
|---|---|---|
| No gap between page and panel in any frame of a 5 s drag, at 60 frames a second | **Met** (0 of 355 on X11, 0 of 566 on Wayland) | Edge met (0 of 464); frame rate fell to 30 while captured |
| Menu draws over a live page, no still picture | Met, X11 and Wayland | Not measured here |
| Scaling never re-lays-out the page | **Not met** with CSS transform; met with the debugging-protocol scale | Met with CSS transform |
| Per-project profile attaches | Met | Not measured here |
| Main window stays sandboxed (renderer setting) | Met | Not measured here |
| 50 debugger-attached closes, no crash | Met | Not measured here |
| Screen readers can read the page | Tree is there (AT-SPI); no real screen reader run | Not measured here |

## 4. How it was run

All paths below are under `/Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314/` (short: `<dl>`).

- **Download:** waited for the existing `gh run download … --name generated_artifacts_linux_arm64` process to exit; did not re-download. `dist.zip` SHA-256 `ed421969512f70a9e2590b4bd6c75770ad6a3ffd6f23e073f30e5cdeb14ff87c`.
- **Unpack:** `unzip -q -o <dl>/builds/linux_arm64/dist.zip -d <dl>/run/linux_arm64`
- **Image:** `docker build -t surface-embed-probe:arm64 <dl>/probe-linux-ctl` – Erfana's own e2e image (`erfana-e2e-linux`, from `e2e/docker/Dockerfile`) plus `weston`, `imagemagick`, `x11-apps` (xwd), `xdotool`, `openbox`, `at-spi2-core`, `python3-gi`, `gir1.2-atspi-2.0`.
- **Build into the container:** Colima shares only `~/Projects` and `~/web-tools`, and the folder was under `~/Downloads` when I started, so the build was copied into a Docker volume instead of mounted from the Mac: `tar -C <dl>/run/linux_arm64 -cf - . | docker run --rm -i -v se-build-arm64:/build surface-embed-probe:arm64 tar -C /build -xf -`. Every test container mounts it read-only (`-v se-build-arm64:/build:ro`). The test app is copied into the container; results are copied out with `docker cp`. The untrusted build never ran on the Mac and had no Mac folder mounted.
- **Containers:** `<dl>/probe-linux-ctl/start.sh <name> <x11|wayland>` → `docker run -d --init --ulimit core=0 --shm-size=2g --user 1000:1000 -v se-build-arm64:/build:ro surface-embed-probe:arm64`, then `session.sh`:
  - X11: `Xvfb :99 -screen 0 1920x1080x24`, `openbox`, a D-Bus session and the accessibility bus.
  - Wayland: the same Xvfb, then `weston --backend=x11 --renderer=pixman --width=1400 --height=900 --shell=kiosk --socket=wl-probe --no-config`. Weston is a real Wayland compositor; it only draws its output into a window on the virtual X screen, which is how screen captures and real key presses reach it. Electron itself got no X display in this mode. One extra run used weston's normal desktop shell (floating window).
- **Run:** `run-probe.sh <tag> <checks>` → `/build/electron --no-sandbox --ozone-platform=<x11|wayland> /tmp/probe --out=/tmp/out --tag=<tag> --checks=<list> --tmp=/tmp/probe-tmp`
  - X11: `1,2,3` · `6,5,5b,5c,9,10,13` · `4` · `3os,8,8os,S,12` · `11,AXP` · `7,7b --cycles=56` · `7c --cycles=50 --heavy-site=https://www.bbc.com/ --allow-host=www.bbc.com` · `8f`
  - Wayland: `1,2,3,3os` · `6,5,5b,5c,9,10,13` · `4` · `8,8os,S,12` (with `PROBE_NO_MENU=1`) · `11,AXP` · `7,7b --cycles=56` · `8f`; desktop shell: `1,2,8,8os` (with `PROBE_NO_XPOINTER=1`)
  - Stock 44.9.3 (X11): `1,8f,8os` · `4,5,7b,9`, with `PROBE_ELECTRON=/build/electron/dist/electron` and the volume `erfana-e2e-node-modules-3d0bb270` mounted read-only.
- **Accessibility switch:** `dbus-send --session --print-reply --dest=org.a11y.Bus /org/a11y/bus org.freedesktop.DBus.Properties.Set string:org.a11y.Status string:IsEnabled variant:boolean:true` (and the same for `ScreenReaderEnabled`) before the check 11 run.
- **Screen captures:** `xwd -silent -id <window>` from the X server (the real composed screen), converted to PNG afterwards; about 70–110 captures a second during the resize. Internal captures: `webContents.capturePage()`.
- **Real input:** `xdotool` (pointer moves, clicks, wheel, `type`, `key ctrl+f`, `key Tab`).

## 5. What I changed

**In the Linux copy of the test app** (`<dl>/probe-app-linux/`, copied from `probe-app/` after the macOS report existed; the macOS files were not edited). Every change is marked `LINUX:` in `main.js`.

- Screen captures: `xwd` + `convert` instead of `screencapture`.
- Real keys and pointer: `xdotool` instead of `osascript`; Ctrl instead of Cmd; pages also record `ctrlKey`.
- No menu bar at start (`Menu.setApplicationMenu(null)`), so the page area equals the window, as on macOS.
- Check 11 reads the AT-SPI tree with a small script (`atspi-dump.py`) instead of the macOS accessibility query.
- New checks: `3os` (real pointer), `8os` (real keys), `8f` (focus hand-back and workarounds), `12` (synthetic composition).
- Records display mode, GPU status and window size in the result file.
- Removed the `sess/` side experiment from the copy.

**On the machine**

- New folders under `<dl>/`: `run/linux_arm64/`, `run/linux_x64/`, `probe-app-linux/`, `probe-linux-ctl/` (scripts and Dockerfiles), `probe-out-linux/` (all raw output and screenshots).
- Docker: images `surface-embed-probe:arm64` and `surface-embed-probe:amd64` and the volume `se-build-arm64` are kept for re-runs (remove with `docker volume rm se-build-arm64` and `docker rmi surface-embed-probe:arm64 surface-embed-probe:amd64`). All containers I started (`se-probe-x11`, `se-probe-wl`, `se-probe-wl2`, `se-probe-stock`, `se-probe-x64`) and the volume `se-build-x64` were removed at the end. Colima was already running; its settings were not changed. No other container was touched.
- Early in the run Docker created an empty folder inside the Colima virtual machine (not on the Mac) for a mount of the old `~/Downloads` path that turned out not to be shared.
- **Network:** the test app loaded `https://example.com/` and `https://www.bbc.com/` from inside the container. Image builds pulled Ubuntu packages. No project or personal data was sent.
- **Erfana repo:** only this file and `surface-embed-linux-shots/` were written (plus the git-ignored `.local/downloads/` folder the coordinator moved the downloads into). Nothing committed. Erfana's e2e Docker image and one e2e volume were used read-only.

## 6. Limits

- **No GPU.** Xvfb has no graphics card and the container has none either, so Chromium drew everything on the CPU (`gpu_compositing: disabled_software`). What that means for the smoothness numbers: the 16.7 ms frame times show that the work fits in a frame on 8 fast cores with a simple page – they are **not** a prediction for a real Linux desktop, where the GPU path, real vertical sync and a compositing window manager change the timing. The **alignment** result (page edge equals panel edge in every captured frame) does not depend on speed: the page and the panel are drawn in the same picture, so it should carry over (inferred). The native-view lag may look different with a GPU.
- **Virtual screen.** 60 Hz comes from Chromium's own timer, not a monitor. Device pixel ratio was 1; fractional scaling was not tested.
- **Wayland compositor.** Weston 13 with software drawing, shown inside the virtual X screen. GNOME (Mutter) and KDE (KWin) were not tested. The kiosk shell makes the window full-screen; a floating window was used for one extra run only.
- **Operating-system sandbox off.** `--no-sandbox` was needed inside Docker. The window's own `sandbox: true` setting was on and verified, but the Linux process sandbox was not exercised.
- **Real input, but not a person.** Keys and clicks came from `xdotool` through the display server. No physical device.
- **Accessibility:** the tree was read with AT-SPI; no screen reader (Orca) was run, and nothing was spoken.
- **IME:** synthetic composition only.
- **Screen captures sample the screen** 70–110 times a second, so a frame can be captured twice or missed; the internal captures cover each drawn frame but are the app's own picture.
- **One simple test page** plus two real sites; no video, no heavy page, no CPU-cost measurement.
- **Stock baseline** ran only on X11 and only for checks 1, 4, 5, 7b, 8 and 9.
- **A test build of a draft** on Chromium 155; the final Electron change may behave differently.
