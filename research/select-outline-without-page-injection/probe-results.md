# Probe results – CDP Overlay outline on a WebContentsView and a `<webview>` guest

**Date:** 2026-12-17 · **Electron** 44.9.3 (stock, `node_modules/electron`), **Chromium** 152.0.7977.167 (both from `process.versions`) · Apple M1 Max, macOS 27.3, one display at **30 Hz**, scale 1 · machine load average 120–165 during the runs (a Chromium build was running).

Probe: `.local/select-outline-without-page-injection/probe/` – `main.js` (the probe), `page.html` (test page with its own page-side instrumentation), `host.html` (`<webview>` host), `run-matrix.sh` (runner), `summarize.js` (table), raw numbers in `probe/out/*.json`. Screenshots: `.local/select-outline-without-page-injection/probe-shots/`.

## Bottom line

- **The DevTools overlay does not touch the page.** In every run (11 configurations, both hosts), the page's own `MutationObserver` saw **0 new records**, `document.querySelectorAll('*').length` stayed **8**, `outerHTML` length stayed **2053**, the box's full computed style hash was **identical**, `scrollWidth`/`scrollHeight` stayed **800 / 6000**, `document.styleSheets.length` stayed **0**, and `elementFromPoint` still returned the box. Clicks reached the page (`click` count +2 as sent).
- **It does not stick to the element during a wheel or gesture scroll.** The outline trails by **18–21 px per captured frame** at ~0.36 px/ms (≈ 50–57 ms, i.e. it shows where the element was one captured frame earlier). Same on a `WebContentsView` and on a `<webview>`, in the page capture, in the host capture and in real macOS window captures (23–24 px trails seen).
- **Script scrolling is exact.** When the page itself scrolls from `requestAnimationFrame` (10 px per frame), the lag was **0 px in all 50 frames** on both hosts – the overlay and a main-thread scroll are painted in the same frame. The lag comes only from compositor-thread scrolling (wheel, trackpad, gesture), which is the common case for users.
- **No bubble.** Only one highlight tool exists at a time: drawing a second marker with `Overlay.highlightRect` **removed the outline** (0 outline pixels in all 27–29 frames), and the rect itself stays fixed in the viewport while the page scrolls. The engine's own info label (`highlightNode` + `showInfo`) is bubble-like and moves with the element (same trail), but its content is fixed (tag, size, accessibility) and it is **removed by the next mouse move or click**.
- **Clicks on a bubble spot go to the page** (the overlay is not hit-testable). Erfana can still take them: an Electron `before-mouse-event` handler with `preventDefault()` swallowed the `mouseDown` in the bubble rect (page `mousedown` 1 instead of 2, `click` 1 instead of 2). Caveat: the page still got the unmatched `mouseup`, which is page-observable – a real guard must swallow the pair.
- **Verdict (measured):** the CDP overlay meets the owner's "nothing in the page" rule but not "no lag" for user scrolling. It is a lag-reduced, DOM-free outline, not a full answer. Consistent with `raw/cdp-overlay.md`, `raw/compositor-sync.md`, `raw/isolated-render-layers.md`.

## Method

- Page: 6000 px tall; blue 200×6 band at document y 880 (content marker, never highlighted) and red 200×100 `#box` at y 900. Start at `scrollY` 400; scroll 500 px down.
- Overlay drawn in green (or magenta) via `webContents.debugger` on the page's own `WebContents` (the `WebContentsView`'s, or the guest's from `did-attach-webview`).
- Scrolls:
  - **wheel** – 50 × `sendInputEvent({type:'mouseWheel', deltaY:-10})`, 16 ms apart (compositor scroll),
  - **gesture** – `Input.synthesizeScrollGesture` 500 px at 600 px/s, mouse source (compositor scroll),
  - **script** – the page's own rAF loop `scrollBy(0,10)` × 50 (main-thread scroll; the "60 fps" loop ran at the display's 30 Hz).
- Capture loop during the scroll: back-to-back `capturePage()` of the page `WebContents` ("page"); for `<webview>` also of the host window's `webContents` ("host", which includes the guest surface); and `screencapture -l <windowId>` of the real macOS window ("os", slow: 3–4 frames per run, so it uses a 5-second oscillating wheel scroll).
- Measure per frame: top of the blue band and top of the green overlay in columns x 290–510; **lag = (green − blue) − the same distance at rest**. 0 = glued.
- Page-side checks read from the test page's own counters (`page.html` `__snap()`): what any page script could see.

## Results – does the outline stay on the element?

Medians over the middle third of each run (steady scroll); "step" = how far the content moved between two captures.

| Host | Overlay | Scroll | Capture | Frames | Content step px | Lag px median / max | Reading |
|---|---|---|---|---|---|---|---|
| WebContentsView | `highlightSourceOrder` outline | wheel | page | 28 | 19 | **19 / 20** | trails by one captured frame |
| WebContentsView | `highlightSourceOrder` | gesture | page | 31 | 20 | **20 / 21** | same |
| WebContentsView | `highlightSourceOrder` | script (rAF) | page | 51 | 10 | **0 / 0** | glued |
| WebContentsView | `highlightNode` (fill) | wheel | page | 29 | 18 | **18 / 20** | same trail as outline |
| WebContentsView | `highlightSourceOrder` | wheel (oscillating) | **macOS window** | 4 | – | 4, −23, 1, −8 | trail visible in real window frames (sign = direction) |
| `<webview>` | `highlightSourceOrder` | wheel | page | 30 | 18 | **18 / 19** | same as WebContentsView |
| `<webview>` | `highlightSourceOrder` | wheel | host window | 31 | 16 | **19 / 20** | same |
| `<webview>` | `highlightSourceOrder` | script (rAF) | page / host | 50 / 50 | 10 | **0 / 0** | glued |
| `<webview>` | `highlightNode` | wheel | page / host | 27 / 29 | 19 | **19 / 20** · **20 / 21** | same |
| `<webview>` | `highlightSourceOrder` | wheel (oscillating) | **macOS window** | 3 | – | 6, 0, −24 | same |

Repeat runs (`view-so-wheel` ×3, `webview-so-wheel` ×2) gave the same medians (18–20 px).

Reading: the lag px equals the content step per frame, so the overlay is drawn **at the previous frame's scroll position**. In time that is ≈ 50–57 ms at this machine's 30 Hz and heavy load (inferred: one 16.7 ms frame on a 60 Hz display; not measured here – the only display runs at 30 Hz). At a 3,000 px/s trackpad fling at 60 Hz that would be a ~50 px gap (inferred, same arithmetic as `raw/compositor-sync.md` § 2).

Screenshots:
- `probe-shots/view-so-wheel-page-mid8.png` – outline 20 px below the red box mid-scroll.
- `probe-shots/view-so-wheel-os-1.png` – real window capture, outline 23 px above the box while scrolling up.
- `probe-shots/view-so-script-page-mid8.png` – script scroll, outline exactly on the box.
- `probe-shots/webview-so-wheel-host-mid3.png` – `<webview>` host-window capture, same trail.

Look of `highlightSourceOrder`: the stroke renders as a **thin dashed line** in the captures (see the shots), not a solid 2 px line as `raw/cdp-overlay.md` § Bottom line inferred from front-end source – the source-order tool's own style. It cannot match the decided Erfana outline (ADR 0007 decision 6) as is.

## Results – bubble attempts

| Attempt | What happened | Evidence |
|---|---|---|
| Outline (`highlightSourceOrder`) + second marker `Overlay.highlightRect` (magenta 26×20 at the box's top-right) | The rect **replaced** the outline: 0 outline pixels in 27/27 (view) and 28/28 + 29/29 (webview) frames. The rect stayed at fixed viewport coordinates while the page scrolled. | `out/view-so_rect-wheel.json`, `out/webview-so_rect-wheel.json`, `probe-shots/view-so_rect-wheel-page-mid8.png` |
| Engine info label: `highlightNode` with `showInfo: true` | Label (tag `div#box`, `200 × 100`, accessibility rows) drawn above the box; it moves with the box with the same one-frame trail; content not customisable; **gone after one mouse move/click** (`overlayAfterClick` no). | `probe-shots/view-nodeinfo-script-rest.png`, `-page-mid8.png`, `-afterclick.png` |
| Persistent container-query border (magenta) + `highlightNode` with label together | Both draw at rest (they can coexist). During the wheel scroll the persistent border was **absent in 29 of 31 frames** (Chromium skips persistent overlays while a scroll is active). | `probe-shots/view-cq_node-wheel-rest.png` vs `-page-mid8.png`; `out/view-cq_node-wheel.json` (`magPresent` 2) |

Conclusion: the overlay cannot carry an Erfana "…" bubble alongside the selected outline. A bubble would have to be drawn elsewhere (Erfana UI, or a host element over a `<webview>`, which lags by its own path – `raw/webview-host-overlay.md`).

Note: in the `showInfo` runs the label's blue text overlapped the scan column, so their lag numbers are not valid (excluded); the trail is visible by eye in `view-cq_node-wheel-page-mid8.png` (≈ 17 px of red above the green fill).

## Results – can the page see it?

Same numbers in every run (`out/*.json` → `page.before`, `page.afterScroll`, `page.afterClick`):

| Check (page-side) | Before | After overlay + scroll + clicks |
|---|---|---|
| `MutationObserver` records (subtree, childList, attributes, characterData) | 1 (from parsing, before the overlay) | 1 – **no new records** |
| `document.querySelectorAll('*').length` | 8 | 8 |
| `documentElement.outerHTML.length` | 2053 | 2053 |
| `getComputedStyle(#box)` – hash of all 477 properties | −824316638 | −824316638 |
| `document.styleSheets.length` | 0 | 0 |
| `scrollWidth` / `scrollHeight` | 800 / 6000 | 800 / 6000 |
| `elementFromPoint` inside the box | `box` | `box` |
| `click` on the box with the outline shown | – | page got it (2 of 2 sent; overlay is not hit-testable) |
| Events seen | `scroll` | `scroll`, `wheel` 50, `mousemove`/`mouseover`/`pointerover` 1, `mousedown`/`mouseup`/`click` 2 – only the input the probe sent |

Not checked here (see `raw/detectability-and-risk.md`): timing traces, `Overlay.enable`'s unbuffered input (more `mousemove` per frame), the accessibility tree being built.

## Clicks on the bubble reaching Erfana

`GUARD=1` run (`out/guard-view-so_rect-wheel.json`): a `page.on('before-mouse-event')` handler called `preventDefault()` for `mouseDown` inside the bubble rect. Result: `swallowed 1`; page `mousedown` 1 (only the box click), `click` 1, **but `mouseup` 2** – the unmatched `mouseup` still reached the page. So Erfana can take bubble presses without the page, but the guard must swallow down **and** up (and the moves in between) to stay invisible. The bubble rect it tests against still comes from main-side geometry that lags during scroll (same as today's band).

## Limits

- 30 Hz display only, synthetic input (`sendInputEvent`, `synthesizeScrollGesture`); no real trackpad fling, no 60/120 Hz; macOS only.
- Heavy machine load (load average 120–165) – capture cadence ~44 ms; lag in px per frame is the reliable figure, lag in ms is not.
- `capturePage` is not the presented frame; the macOS window captures (7 frames total) agree in kind but are few.
- Not tested: nested scrollers, OOPIFs, page zoom, busy page main thread (see `raw/compositor-sync.md`: 3–6 frames when busy), Surface Embed build.

## Sources

- Probe code and data: `.local/select-outline-without-page-injection/probe/main.js`, `probe/page.html`, `probe/out/*.json` (2026-12-17).
- Chromium 152.0.7977.167 source as cited in `raw/cdp-overlay.md` (overlay layer in root property-tree state, `inspector_overlay_agent.cc:429`; not hit-testable `:402`; persistent overlays skipped on scroll `:1469-1475`; `NodeHighlightTool::HideOnMouseMove` `inspect_tools.cc:384`).
- Electron `debugger` API: https://www.electronjs.org/docs/latest/api/debugger ; `before-mouse-event`: https://www.electronjs.org/docs/latest/api/web-contents#event-before-mouse-event (Electron 44 docs).
- Chrome DevTools Protocol, Overlay domain (experimental): https://chromedevtools.github.io/devtools-protocol/tot/Overlay/
