# Candidate "compositor-sync" – keep the Select outline outside the page, synchronised with scrolling

**Date:** 2026-12-17 · **Machine:** Apple M1 Max, macOS 26.5.1, one display 3840 × 1440 at **30 Hz**, scale 1 · **Electron:** 44.9.3 (Chromium 152.0.7977.167, read from `process.versions.chrome`) · **Source read at tag** `152.0.7977.167` unless noted.

## 1. Bottom line

- **Not achievable.** Nothing drawn outside the page's own layer tree can follow a scroll in the same frame. The best case measured here is **exactly 1 frame behind** (33 ms at 30 Hz, about 16 ms at 60 Hz). The typical case is **1–2 frames**. When the page's main thread is busy, it is **3–7 frames behind and moves in steps** – that is the "jump".
- **Why** (from source): the page is scrolled on the renderer's compositor thread, inside the page's own compositor frame. Anything else is a separate compositor client: the host page, a native window, or even DevTools' own overlay layer, which sits at the root, not on the scroll node. It can only learn the new scroll offset after that frame exists, and then needs at least one more frame to draw. Chromium's display compositor (viz) joins the latest frame of each client. It does not wait for the frames to match.
- **Chromium's own DevTools agrees.** It does not try to follow scrolling. It hides its persistent grid/flex overlays while the page scrolls (`inspector_overlay_agent.cc:1469` "Skip drawing persistent_tool_ on page scroll"), and its node highlight trails by one frame (measured below).
- **The only frame-exact, non-DOM drawing in Chromium** is a layer recorded **into the element's own property-tree state**, as the tap highlight does (`LinkHighlightImpl`, `link_highlight_impl.cc:358-362`). It is not reachable from stock Electron or CDP (Chrome DevTools Protocol, the debugging channel Erfana already uses). It would need a Chromium patch, which is a different candidate (see § 7).
- **Verdict for this candidate: reject** as the answer to the owner's question. It is worth keeping only as an improvement *inside* today's band. The cheapest useful piece is the screencast scroll offset (§ 4.3): 1–2 frames, and it does not depend on the page's main thread. It covers the root scroller only, and it does not remove the trailing.

## 2. What was measured

Probe app (plain JS, stock Electron 44.9.3 from `node_modules`): `/Users/marcinobel/Projects/erfana/.local/select-outline-without-page-injection/probe-compositor-sync/` (`main.js`, `host.html`, `preload.js`, `rec.html`, `rec-preload.js`, `summarize.js`, results in `out/*.json`).

- A host window holds a `<webview>` (700 × 560). The guest is a 6000 px tall white page with one solid red 300 × 150 box (`#box`) at document y = 900.
- A **blue** overlay of exactly the box's size is drawn by one of these methods:
  - `engine` – `Overlay.enable` + `Overlay.highlightNode({nodeId, highlightConfig:{contentColor: blue, showInfo:false}})`. This is drawn by Blink's inspector overlay inside the guest renderer – no DOM node.
  - `poll` – a host `<div>` over the `<webview>`, moved by `transform` from back-to-back `DOM.getContentQuads` reads in main (as fast as CDP answers – 24,000–61,000 reads per 2–3 s run), sent to the host renderer over IPC.
  - `screencast` – the same host `<div>`, moved from `Page.screencastFrame.metadata.scrollOffsetY` (`Page.startScreencast`, 160 × 128 JPEG, `everyNthFrame: 1`, acked each frame).
  - `none` – no overlay (a baseline that checks the scan).
- The scroll is `Input.synthesizeScrollGesture` (mouse wheel source, `preventFling`), 800 px/s, or 1600 px/s. It goes through the browser's synthetic gesture path into the guest compositor, so it is a real **compositor-thread scroll**.
- **Measuring.** For each captured frame, one pixel column through the box is scanned. The red pixels left visible beside the blue show how far the overlay trails the content, in the same frame. Lag in frames = lag px ÷ scroll px per frame (≈ 26.5 px at 800 px/s, 30 Hz).
- **Capture method matters.** `webContents.capturePage()` on the host is **wrong for this question**. It reported the `poll` overlay at **0 px lag** (`out/poll-b0.json`, `out/s1600-poll-r*.json`). Real OS capture of the window shows 1–2 frames. The numbers below therefore come from **OS window capture**: a `desktopCapturer` window stream recorded with `requestVideoFrameCallback` in a hidden recorder window (`rec.html`, files `out/st-*.json`). A few `screencapture -l` stills (`out/scr-*.json`, `out/screen-*.json`) agree with them.
- `busy=8`: the guest runs `setInterval(() => busy-wait 8 ms, 5)`, which keeps its main thread about two-thirds busy. Scrolling stays smooth, because it runs on the compositor thread.

### Results (OS window capture, 30 Hz, 800 px/s ≈ 26.5 px per frame)

| Method | Page main thread | Lag per frame, px (median / max) | Lag in frames | Steady or jumping | File |
|---|---|---|---|---|---|
| Overlay domain `highlightNode` (in-renderer, no DOM) | idle | 27 / 28 | **1.0** | steady | `st-engine-r1/r2.json` |
| same | busy (8 ms / 5 ms) | 108 / 162 | **3–6** | steps 80→108→134→160 – jumps | `st-engine-b8.json` |
| Host `<div>` from `DOM.getContentQuads` polling | idle | run 1: 54 / 55 · run 2: 27 / 28 | **1–2** (fixed within a run, phase-dependent) | steady within run, 1 outlier | `st-poll-r1/r2.json` |
| same | busy | 134 / 188 | **4–7** | jumps | `st-poll-b8.json` |
| Host `<div>` from `Page.screencastFrame` scroll offset | idle | 53 / 55 | **2** (some frames 1) | mostly steady, occasional 1-frame wobble | `st-screencast-r1/r2.json` |
| same | busy | 27 / 34 | **1** | steady – not tied to main thread | `st-screencast-b8.json` |

Earlier runs with `capturePage` (`out/engine-*.json`, `out/screencast-*.json`, `out/s1600-*.json`) show the same pattern for `engine` (1.0 frame idle at 800 and 1600 px/s; 4–6 busy) and for `screencast` (1–2 frames, still 1–2 when busy).

**What that looks like.** At 60 Hz, a trackpad fling of 3,000 px/s means 50 px per frame. A one-frame lag is then a 50 px gap between the outline and the element during the fling – the "swimming" the owner sees. On a page whose main thread is busy (ads, analytics, frameworks), the polled or engine outline holds still for 3–4 frames and then snaps – the "jump". (inferred from the measured frame counts; 60/120 Hz were not measurable on this 30 Hz display. Fixed costs in ms – IPC, CDP round trip – make the frame count **grow** at higher refresh rates, not shrink.)

## 3. Why no outside overlay can be frame-exact (mechanism, with sources)

1. **Scroll happens on the compositor thread of the page's renderer.** The scroll offset that is drawn belongs to the page's own `CompositorFrame`. The main thread learns it only at the next commit: `WebFrameWidgetImpl::UpdateCompositorScrollState(commit_data)` → `devtools->SetPageIsScrolling(...)` (`third_party/blink/renderer/core/frame/web_frame_widget_impl.cc:1587-1592`). All DOM-based CDP reads (`DOM.getContentQuads`, `DOM.getBoxModel`, `Runtime.evaluate`) run on that main thread. They are therefore always at least one commit behind, and they stall while page script runs.
2. **viz joins frames from separate clients without waiting for them to match.** `SurfaceAggregator` takes the latest active frame of each embedded surface (`components/viz/service/display/surface_aggregator.cc:677` `GetLatestInFlightSurface(range)`, `:697` `HasActiveFrame()`). Surface synchronisation via `LocalSurfaceId` covers **size/embedding** changes, not content. So the host frame that carries the overlay is never tied to the guest frame with the new scroll offset. (Mechanism read from source; the measured 1–2 frame phase that changes run to run fits it.)
3. **The browser process gets no compositor scroll offset on desktop.** `RenderFrameMetadata.root_scroll_offset` exists (`cc/trees/render_frame_metadata.h:70-71`). The renderer strips it outside Android/iOS: "On non-Android, sending |root_scroll_offset| outside of tests would leave the browser process with out of date information" (`third_party/blink/renderer/platform/widget/compositing/render_frame_metadata_observer_impl.cc:90-95`). The per-scroll observer `OnRootScrollOffsetChanged` and `RootScrollOffsetUpdateFrequency` are `#if BUILDFLAG(IS_ANDROID) || BUILDFLAG(IS_IOS)` only (`content/public/browser/render_frame_metadata_provider.h:45-48`; `cc/mojom/render_frame_metadata.mojom:125-134`). Electron exposes nothing in its place (inferred: no such event in Electron's `webContents` API as of 44).
4. **A native child window (today's band) is worse still.** On macOS it is a separate `NSWindow` that WindowServer joins with Chromium's own `CALayer` tree. Nothing makes them commit together, so it adds its own frame of skew, and on Windows/Linux it adds the parent-move lag already noted in ADR 0007 § "Placement lag" (`docs/adrs/0007-pick-overlay-engine-drawn-through-cdp.md:179`). (inferred for macOS; not measured here)

## 4. Each signal named in the brief

### 4.1 Overlay domain (`Overlay.highlightNode` / `highlightQuad`)
- **Where it draws:** a `FrameOverlay` that holds a `cc::PictureLayer`, painted from an internal "overlay page" – **not** the page DOM. The layer is recorded in **`PropertyTreeState::Root()`** (`third_party/blink/renderer/core/inspector/inspector_overlay_agent.cc:425-431`). It is therefore not attached to the scroll node, and a compositor scroll leaves it behind until the main thread paints again. `FrameOverlay::UpdatePrePaint()` invalidates it on every lifecycle (`frame_overlay.cc:69-73`), so it catches up one main frame later – **measured 1.0 frame idle, 3–6 busy**.
- **Hit testing:** `layer_->SetHitTestable(false)` (`inspector_overlay_agent.cc:402`). The overlay cannot take a click. Only an inspect tool forwards input (`HandleInputEvent`, `:1343ff`), and `setInspectMode` swallows mouse moves (ADR 0007 decision 5). So **the bubble cannot live here**.
- **Style:** `HighlightConfig` offers only box **fills** (content/padding/border/margin), info tooltip, rulers and extension lines (`Overlay.pdl:120-159`). There is no stroke-only outline for an ordinary element, no two-tone line and no custom bubble. A fill breaks owner decision Q2 ("outline only", ADR 0007 decision 6). `highlightQuad` has an outline colour, but its quad is fixed in viewport coordinates, so it does **not** follow scrolling at all (this is today's Wayland fallback).
- **Page visibility:** no DOM node, no style change, no listener. The page can at most notice timing (extra main-thread paint work per frame while it shows – inferred from the per-lifecycle invalidate).
- **Net:** the most "invisible" outside drawing, and the best measured lag (1 frame idle), but it is still 1 frame, it jumps when busy, it cannot draw the decided look and it cannot hold the bubble.

### 4.2 `DOM.getContentQuads` / `DOM.getBoxModel` polling (each frame or as fast as possible)
- Runs on the page's main thread, and forces a style and layout update for each read (inferred from the domain's contract: "Returns quads that describe node position on the page", `DOM.pdl:372-384`). It covers nested scrollers, transforms, animations and frames – any movement.
- **Measured 1–2 frames idle, 4–7 busy**, at a cost of tens of thousands of CDP round trips per second when run flat out. At one read per frame (`TRACK_MS = 16`, `pickSelected.ts:52`, today's tracking) the lag can only be equal or larger.
- **Page visibility:** a read-only DOM read; the page cannot observe it except as main-thread time (each forced layout costs the page CPU – inferred).

### 4.3 `Page.screencastFrame` metadata (`scrollOffsetX/Y`)
- The offset comes from the **compositor frame's** metadata – the value actually drawn: `FrameSinkVideoCapturerImpl` copies `frame_metadata.root_scroll_offset` into the video frame (`components/viz/service/frame_sinks/video_capture/frame_sink_video_capturer_impl.cc:976-977`). `PageHandler` reads it back into `ScreencastFrameMetadata` (`content/browser/devtools/protocol/page_handler.cc:155-178, 208-214`; protocol: `Page.pdl:376-391`, event `Page.pdl:1712`).
- Because it is a compositor value, it **does not stall when the main thread is busy** (measured: 1 frame with `busy=8`, against 4–6 for the main-thread methods).
- **Limits:** it covers the **root scroller only** (a scrolling `<div>` or an app shell with its own scroller gives nothing). It arrives after GPU readback + JPEG encode + ack, so it lags 1–2 frames and wobbles by a frame. It costs one capture and encode per frame for as long as it runs (minimised with 160 × 128, quality 1). It is experimental.
- **Page visibility:** none (the capture is in viz/browser).

### 4.4 LayerTree domain
- `LayerTree.layerTreeDidChange` is built on the main thread (`inspector_layer_tree_agent.cc:281-283`). Layer offsets are hard-coded `0` (`:200-206`, "TODO(pdr): … we can remove setOffsetX and setOffsetY"). It carries no live scroll offset and is expensive (it builds the whole layer tree). **Dead end.**

### 4.5 Animation, Performance, Tracing domains
- `Animation` reports the page's own CSS/Web Animations, not scrolling. `Performance`/`PerformanceTimeline` give metrics and layout-shift/LCP entries, not scroll offsets. `Tracing` (`ScrollUpdate`, `EventLatency` events) is buffered and arrives in chunks long after the frame. **None gives a per-frame scroll signal** (read from the protocol PDLs; not measured).
- Chromium "scroll-linked" machinery (scroll-driven animations / `ScrollTimeline` on the compositor) works **only inside the page's own layer tree** – using it means putting something in the page.
- Listening for `scroll` in the page (a `Runtime.addBinding` + listener, or `DOMDebugger` event breakpoints) is an injected listener or a pause – excluded by the brief, and still main-thread bound.

### 4.6 Input-side prediction (move the overlay from the wheel deltas Erfana already sees)
- Erfana's main already receives the tab's wheel events (`BrowserTabPick.ts:290`, `mouse.type === 'mouseWheel'`). The overlay could be shifted by each delta at once, before the page draws, and then corrected from 4.2/4.3.
- **It cannot be exact** (inferred, from how Chromium scrolls). Wheel deltas are turned into animated smooth scrolls on Windows/Linux. Chromium resamples and predicts input on the compositor at vsync. Scroll chaining, nested scrollers, scroll-snap, edges, `overscroll-behavior` and non-passive page wheel handlers all change what actually scrolls. Each wrong guess is corrected a frame or more later – a visible **jump**, the very symptom we are trying to remove. Keyboard, script and find-in-page scrolls have no input to predict from.

### 4.7 requestAnimationFrame-driven polling in the host
- A host `rAF` loop that reads geometry is just 4.2 or 4.3 driven from the host frame clock. It can save the main → renderer IPC hop, but not the lag described in § 3. Cost: one CDP round trip per frame into the guest's main thread (4.2), or a screencast frame (4.3).

## 5. The bubble and clicks

- **Host-drawn bubble (host DOM over a `<webview>`):** clicks land on Erfana's element, not the page. This was verified on both stock `<webview>` and the Surface Embed build ("Click on the overlay: overlay got 1 click, guest 0", `.local/browser-tab-direction/surface-embed-macos-test.md` § 2 check 3). Any style is possible. **It trails scrolling by the same 1–2+ frames** as § 2.
- **Today's `WebContentsView`:** host DOM cannot sit above the page view, so the bubble needs the band child window (`pickBandWindow.ts`) or a menu-layer view (ADR 0011). Each is a separate surface or window, with the same or worse skew (§ 3.4).
- **Engine overlay:** not hit-testable (§ 4.1), so it cannot hold the bubble.

## 6. With `<webview>` and later Surface Embed

- `<webview>` (stock) and Surface Embed both put the guest in a **separate compositor client embedded by `SurfaceDrawQuad`** in the host frame. The host overlay is therefore still synchronised only by timing luck, as § 3.2 describes. The Surface Embed test made the *resize* edge frame-exact (`surface-embed-macos-test.md` check 4), but resize is driven by the host. Scroll is driven by the guest, and nothing in that build ties the host frame to the guest's scroll (inferred; the recommendation says the same: "Nothing new for overlays", `.local/browser-tab-direction/recommendation.md` § 3 table). These methods work the same way on all three hosts – no better, no worse.

## 7. What *would* be frame-exact without a DOM node (outside this candidate – needs a Chromium patch)

- Chromium already draws one non-DOM highlight that moves with compositor scrolling: the tap/link highlight. `LinkHighlightImpl::Paint` records its `cc::PictureLayer` as a foreign layer in **the element fragment's own `LocalBorderBoxProperties()`** – its transform, scroll and clip nodes (`third_party/blink/renderer/core/paint/link_highlight_impl.cc:358-362`). The compositor therefore moves it in the same frame as the content. The inspector overlay does the opposite (`PropertyTreeState::Root()`, § 4.1).
- An Electron/Chromium patch could add a "Select highlight" built the same way: a foreign layer per selected/hovered node, recorded in that node's property-tree state, painted by Erfana's colours, triggered from the browser process, never in the DOM and not visible to page script. It would be **frame-exact, 0 frames** (inferred from the `LinkHighlightImpl` precedent; not built or measured). The bubble could then be a second such layer for looks, with the click routed by Erfana's existing main-process hit test (`PickSelected.bubbleAt`) on the mouse-down it already intercepts. The cost is carrying a Chromium patch in Erfana's Electron build. That is a separate candidate for the orchestrator to weigh (the repo already has a patched-Electron work stream).

## 8. Cost summary of this candidate's best variant

| Variant | Lag (idle / busy page) | Covers | Bubble clickable | Page can observe | Cost |
|---|---|---|---|---|---|
| Engine overlay (`highlightNode`) | 1 / 3–6 frames | any element | no | no DOM; timing only | low; fills only – breaks the outline-only decision |
| Host overlay + `getContentQuads` polling | 1–2 / 4–7 | any element, any scroller | yes (host) | no DOM; main-thread time | high CDP traffic |
| Host overlay + screencast offset | 1–2 / 1 | root scroller only | yes (host) | no | one capture+encode per frame |
| Host overlay + wheel prediction | ~0–1 on average, wrong on corrections | wheel scrolls only | yes | no | complex, jumps on mispredict |

None meets "no lag or jump".

## 9. Limits of this research

- 30 Hz display only; 60/120 Hz and ProMotion were not measured. Windows and Linux were not run.
- Only synthetic mouse-wheel gestures at 800 and 1,600 px/s; no trackpad fling, keyboard or script scroll.
- The OS capture (`desktopCapturer` stream) has its own pipeline. It reflects WindowServer's composited window, but it may drop or duplicate frames (seen: a few duplicates). The lag was measured within each captured frame, so dropped frames do not bias it.
- Two to three runs per configuration. Another agent's Electron probe was running on the same machine during part of the runs, which may explain the 1-frame vs 2-frame phase difference between `poll` runs.
- Source was read at Chromium 152.0.7977.167 (Electron 44.9.3's version). Line numbers refer to that tag: `https://github.com/chromium/chromium/blob/152.0.7977.167/<path>`.
- Repo code read: `src/main/services/browser/pick/pickSelected.ts:1-56`, `pickPageMark.ts:1-40`, `pickPageMarkScript.ts` (header), `pickBandWindow.ts:1-30`, `pickHover.ts` (scroll handling), `BrowserTabPick.ts:290-297`, `docs/adrs/0007-pick-overlay-engine-drawn-through-cdp.md`.
