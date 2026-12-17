# Candidate: CDP Overlay domain (the DevTools inspect highlight)

Researched 2026-12-17 against Electron 44.9.3 / Chromium 152.0.7977.167 (the repo's installed Electron, `process.versions.chrome` printed by the probe). Chromium sources read at tag `152.0.7977.167` (and `main` for comparison – same behaviour). Probe script: `.local/select-outline-without-page-injection/raw/cdp-overlay-probe.js` (copy of the scratch probe; run with `node_modules/electron/dist/Electron.app/Contents/MacOS/Electron <path> --mode=node|quad|source|cq [--busy]`).

## Bottom line

- **It does not touch the page DOM, layout or styles, and input passes straight through** – the highlight is painted by a private, separate Blink page (the "overlay page") into one non-hit-testable layer stacked over the frame. Confirmed by source and by the probe (no mutation records, node count, `outerHTML` length and `elementFromPoint` unchanged; page still receives `mousemove`).
- **It does not follow scrolling without lag.** The overlay is repainted on the page's *main thread* and sits in the *root* (viewport) layer space, not in the scroller's space. During a compositor (threaded) scroll it trails the content by one captured frame – measured 14–17 CSS px at ~500 px/s wheel scroll, 32 px spikes with a janky main thread. That is far better than today's child window (which hides on wheel and re-reads after 150 ms), but it is visibly "swimming", not glued. The only way to get zero lag is to be in the page's own scroll/property tree (what U19 achieves by being in the DOM) or a Chromium patch.
- **No custom bubble, no clickable Erfana UI.** Shapes are fixed: quads/rects in viewport coords, node box rings, the DevTools info tooltip, grid/flex/container/scroll-snap/isolation overlays, a hinge rectangle, a display-cutout shape, and the "Paused in debugger" bar. The overlay layer is `SetHitTestable(false)`; highlight tools do not forward input to the overlay, so a bubble drawn there could never receive a click – Erfana would still need its own hit-zone (e.g. the existing `before-mouse-event` click guard), positioned from main-side geometry that itself lags.
- **One tool slot per local-root frame.** Hover and selected outlines cannot both be engine-drawn in the same frame at the same time (`SetInspectTool` replaces the previous tool). `highlightNode` also **disappears on the next mouse move** over the page.
- **Best partial use:** `Overlay.highlightSourceOrder` with `childOutlineColor` transparent draws a 2 px solid outline of the node's **border box** in any colour, **survives mouse moves**, and **tracks scroll with the same 1-frame lag**. It could carry the *selected* outline (no bubble) on every platform, including Wayland. Verdict: **niche** – a lag-reduced, DOM-free outline fallback, not an answer to the owner's full ask (outline + bubble + hover, no lag).

## How it is drawn (source)

All paths: `https://raw.githubusercontent.com/chromium/chromium/152.0.7977.167/third_party/blink/renderer/...`

| Fact | Where |
|---|---|
| The overlay is a `FrameOverlay` whose delegate owns a `cc::PictureLayer`, drawable and **not hit-testable** | `core/inspector/inspector_overlay_agent.cc:398-402` |
| The layer is recorded as a foreign layer in `PropertyTreeState::Root()` – i.e. viewport space, not attached to any scroll node or transform of the page | `inspector_overlay_agent.cc:429` (comment: "the overlay layer needs to be in the root property tree state") |
| Content comes from a **separate non-ordinary Blink Page** (`Page::CreateNonOrdinary`) with its own document and script (the DevTools `inspector_overlay` bundle); page scripts have no handle to it | `inspector_overlay_agent.cc:1545-1576` |
| Every repaint runs `PaintOverlayPage()`: resize overlay frame to the visual viewport, run the active tool's `Draw` (which `EvaluateInOverlay("drawHighlight", …)` with geometry computed from the page's **current main-thread layout/scroll**), lifecycle-update the overlay page twice | `inspector_overlay_agent.cc:1444-1500` |
| `FrameOverlay::UpdatePrePaint` invalidates the overlay on every main-thread lifecycle while visible | `core/frame/frame_overlay.cc:69-73` |
| Persistent overlays (grid, flex, container, scroll-snap, isolated) are **skipped while a scroll gesture is active** (`is_page_scrolling_`, fed from compositor commit data) | `inspector_overlay_agent.cc:1338, 1469-1475`; `core/frame/web_frame_widget_impl.cc:1592` |
| In an out-of-process iframe the overlay is sized to that frame's view (clipped to the iframe) | `frame_overlay.cc:75-79` |
| Device-emulation scale is baked into the layer; page zoom is handled through `WindowToViewportScale` | `inspector_overlay_agent.cc:423-433, 1444-1460` |

**Why it lags (inferred from the above, confirmed by measurement):** with threaded scrolling the impl (compositor) thread moves the page's scroll layer immediately; the overlay picture is produced by the main thread from the scroll offset it saw at BeginMainFrame, then committed. Content and overlay land in the same compositor frame, but the overlay's coordinates are from an older scroll offset. A long main-thread task freezes the overlay while the compositor keeps scrolling the page.

## Measured behaviour (probe, Electron 44.9.3, macOS, this machine)

Setup: tall page, red 200x100 box at (300,400); highlight in pure green; 40 wheel events (`sendInputEvent mouseWheel`, threaded scroll); frames captured with `Page.startScreencast` (PNG, every frame – about 30 fps, ~33 ms apart). Columns: page `scrollY`, top of red content, top of green overlay (CSS px in the viewport).

| Command | Drawn | Survives a page `mousemove` | During scroll |
|---|---|---|---|
| `Overlay.highlightQuad` / `highlightRect` | yes (1200 green px) | yes | **does not move at all** – viewport-fixed (green stayed at y=399 while red went 401→80) |
| `Overlay.highlightNode` (content fill) | yes (20000 px) | **no – gone** (0 px after one move) | follows, **lags one captured frame**: green top equals previous frame's red top; diff 3→17→3 px at ~480 px/s |
| `Overlay.highlightNode`, page busy (60 ms loop every 70 ms) | yes | no | diff mostly 16 px, **32 px spikes** (2 frames) |
| `Overlay.highlightSourceOrder` (parent outline green, children transparent) | yes (588 px – 2 px stroke) | **yes** | follows, same 1-frame lag (e.g. scrollY 98: red 302, green 317) |
| `Overlay.setShowContainerQueryOverlays` (dashed border) | yes (202 px) | yes | not measured (the run hung); by source it is **hidden for the duration of a scroll gesture** |

Caveat: the screencast runs at about 30 fps, so "one captured frame" is ~33 ms; whether that is one or two display vsyncs on this display is **unverified**. Both content and overlay are taken from the same compositor frame, so the offset itself is real.

`highlightNode` with only `contentOutlineColor` and a transparent `contentColor` drew **nothing** in the probe (first run); a fill was needed. By source, `highlightNode` can outline only the **content box** (`content_outline`); padding/border/margin get fills only (`core/inspector/inspector_highlight.cc` `AppendNodeHighlight`, `main` lines 2420-2443). `highlightSourceOrder` strokes the **border box** (`InspectorSourceOrderHighlight`, `inspector_highlight.cc` `main` 2207-2217; stroke width 2 px in `devtools-frontend/inspector_overlay/highlight_common.ts` `drawPath`, lines 276-300).

## Can the page detect it?

| Channel | Result |
|---|---|
| DOM / mutations | **No.** Probe: 0 `MutationObserver` records, same node count and `outerHTML` length before/after highlight and scroll. The overlay page is a separate `Page` (source above). |
| Layout / computed style / hit testing | **No.** `getComputedStyle` unchanged, `elementFromPoint` still returns the box (layer is not hit-testable). |
| Input | Highlight tools return `ForwardEventsToOverlay() == false` (`core/inspector/inspect_tools.cc:334, 372`), so events reach the page; probe page counted the `mousemove`. **But** `Overlay.enable` calls `SetNeedsUnbufferedInput(true)` (`inspector_overlay_agent.cc:602`): input stops being rAF-aligned, so a page can see more `mousemove`/`pointermove` events per frame. Erfana already enables `Overlay` in pick mode (`src/main/services/browser/cdp/BrowserCdpSession.ts:288, 341`), so this is not new. |
| Accessibility | `SetInspectTool` creates an `AXContext` in inspector mode for the document (`inspector_overlay_agent.cc:1914`, `EnsureAXContext`): the accessibility tree is built and kept up to date. Not visible to page script (no AOM); costs main-thread time. *Inferred: observable only through timing.* |
| Timing / performance | The overlay page's lifecycle and JS run on the page's main thread every frame while visible. The probe saw no long-animation-frame entries in the normal case; a page measuring frame cost could in principle notice. *Inferred, small.* |
| Pixels | Present in `capturePage` (ADR 0007 probe table, `docs/adrs/0007-pick-overlay-engine-drawn-through-cdp.md:179`) and so in any compositor capture; a page cannot read compositor pixels without screen-capture consent. |
| Debugger attachment | Pre-existing: the CDP session is already attached for pick. |

## Styling and shapes

From `Overlay.pdl` at 152 (`third_party/blink/public/devtools_protocol/domains/Overlay.pdl`, whole domain is **experimental**, line 8):

- Colours: every config takes RGBA (fill, outline). Line styles (`LineStyle` solid/dashed/dotted) only in grid/flex/container/scroll-snap configs.
- Labels: `highlightNode` `showInfo` gives DevTools' own tooltip (tag, classes, size, colour, font, a11y name/role) – content not customisable. Source-order draws child **number badges** (with transparent child colour: invisible – *inferred from front-end code, `tool_source_order.ts` sets the badge colour to the outline colour*).
- Free shapes: none tied to an element. `setShowHinge` (one rectangle), `setShowDisplayCutout` (rectangle/pill/notch/circle) and `highlightQuad` are fixed in viewport coordinates, do not follow scroll.
- Custom text: only `setPausedInDebuggerMessage` (fixed top bar with resume/step buttons that *do* take clicks, because `PausedInDebuggerTool` forwards events to the overlay) – unrelated UI, unusable as a bubble.
- Only **one** tool at a time per overlay agent (`SetInspectTool` clears the previous one, `inspector_overlay_agent.cc:1889-1916`); persistent overlays draw alongside only `NodeHighlightTool` and `PersistentTool` (`SupportsPersistentOverlays`).

Conclusion: an Erfana "…" bubble cannot be drawn by the engine, and nothing it draws can be clicked by the user to reach Erfana.

## Input

- `Overlay.setInspectMode` swallows mouse events (ADR 0007 decision 5 and probe table line 175 – page receives none); not usable.
- Plain highlights do not block or alter input (above). Clicks on where a bubble would be would go to the page unless Erfana intercepts them in main (`before-mouse-event` + `preventDefault`, as the existing click guard does – `docs/adrs/0007-*.md:25`). That intercept rect would be computed from CDP reads in main, so it lags exactly like today's band.
- `highlightNode` is removed by `InspectorOverlayAgent::HandleInputEvent` → `PickTheRightTool()` on the first mouse move (`inspector_overlay_agent.cc:1386-1390`, `NodeHighlightTool::HideOnMouseMove` returns true at `inspect_tools.cc:384`). For a hover outline Erfana would re-send after each hit test, giving a hide-then-redraw gap per move (*inferred: possible flicker; not measured*).

## Frames, zoom, emulation, platforms

- **OOPIF:** each local root has its own overlay agent; the highlight must be sent on the session that owns the node (as `pickHighlight.ts` already does for `highlightQuad`) and is clipped to that iframe (`frame_overlay.cc:75-79`). Bonus: two different local roots can each show one tool. Same-process iframes share the top frame's agent.
- **Zoom / device emulation:** handled in the engine (`EmulationScaleFactor`, `WindowToViewportScale`); `highlightNode`/`highlightSourceOrder` compute from layout so they stay correct; `highlightQuad` coordinates are viewport CSS px and are the caller's problem.
- **Platforms:** drawn inside the renderer's compositor frame, so identical on macOS, Windows, Linux X11 and **Wayland** (removes the child-window placement problem). The probe ran on macOS only; Windows/Linux not run (*inferred from source: no platform code in this path*).

## Electron and the future embedding

- Reached through `webContents.debugger.attach()/sendCommand()` (Electron docs: https://www.electronjs.org/docs/latest/api/debugger). Erfana already holds this session and allow-lists `Overlay.highlightQuad` (`src/main/services/browser/cdp/cdpAllowList.test.ts:70-73`); `highlightSourceOrder` would need a new pinned allow-list entry.
- `<webview>`: the guest is its own `WebContents`, reachable from main (`did-attach-webview` / `webContents.fromId`), so the same debugger path works. *Inferred.*
- Surface Embed (`.local/browser-tab-direction/recommendation.md:38`): still a Blink renderer with a DevTools agent; the overlay lives in the guest's compositor frame, so it should travel with the guest surface. *Inferred, not tested.*
- Risk: the whole domain is experimental; `highlightSourceOrder`, `HideOnMouseMove` and the persistent-overlay scroll rule can change between Chromium versions (they were identical between 152 and `main` on 2026-12-17).

## What would make it lag-free (outside this candidate)

The lag is structural: the overlay layer is in root property-tree state and painted by the main thread. A zero-lag outline must be composited under the target's scroll/transform nodes. Within stock Chromium that means page DOM (U19). With a patched Chromium/Electron, an `InspectorPageOverlayDelegate`-like foreign layer recorded with the target node's `PropertyTreeState` (scroll + transform) instead of `Root()` would scroll on the compositor with the content. *Inferred – not prototyped; a non-trivial patch to maintain.*

## Recommendation for the synthesis

- Use as: optional DOM-free **selected-outline** renderer via `Overlay.highlightSourceOrder` (border-box, custom colour, 2 px, persists across mouse moves, ~1 frame of scroll trail, all platforms). Keep the bubble and hover elsewhere.
- Do not use for: the bubble (impossible), a zero-lag guarantee (impossible), hover + selected together in one frame (one tool slot), `highlightQuad` while scrolling (viewport-fixed).
- Before adopting: measure the trail on a 120 Hz display with a frame-accurate capture (screen recording rather than screencast), and on Windows/Linux.
