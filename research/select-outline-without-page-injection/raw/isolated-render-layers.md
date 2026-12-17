# Candidate: isolated render layers (painting over the page inside Chromium, without DOM)

Date: 2026-12-17 · Electron 44.9.3 / Chromium 152.0.7977.167 (macOS, measured) · Chromium source read at `chromium/chromium` main, head commit 71840580 (2026-12-17)

## Bottom line

- **No Chromium/Electron layer gives all three: no page footprint, a custom clickable bubble, and zero-lag scroll following.**
- **The closest one is the DevTools overlay** (`Overlay.*`, the layer Erfana already uses as its Wayland fallback). The page cannot see it: no DOM, no styles, no script, no hit-testing. It **follows scrolling by itself**, but in our measurement it **trails the content by exactly one frame** (about 8–20 px at normal wheel speed). It can draw only fixed shapes (filled boxes, one-colour lines), **no custom "…" bubble**, and it never takes clicks.
  - `highlightNode` follows scrolling (one frame behind) but **disappears on the next mouse move** – measured. Usable for the hover outline only if re-sent after every move.
  - `setShowContainerQueryOverlays` works on **any element** (not just query containers), stays visible through mouse moves and `hideHighlight`, and can show several elements at once. But Chromium **hides it for the whole scroll gesture** – measured, and written into the source – so while scrolling the selected outline is gone, not glued.
  - `highlightQuad` / `highlightRect` (today's fallback) **do not follow scrolling** – measured.
- **CSS Custom Highlight API from an isolated world: rejected.** The page can see it (`CSS.highlights.size` = 1, the name, `highlightsFromPoint`, and the computed style) – measured. It can also only colour text runs: no border and no bubble.
- **Paint flashing, layer borders, FPS meter, hinge, isolated-element mode, View Transitions, Document Picture-in-Picture: rejected.** Each one fails on at least one test: it cannot be aimed at one element, it does not follow scrolling, it writes inline styles into the page, or it is a page API the page can see.
- **Off-screen rendering (OSR) with our own compositing: rejected for the Select outline.** The frames carry no scroll offset, so Erfana would still have to guess where the element is in each frame. That is the same lag problem, and OSR has the main-tab costs already listed in `.local/browser-tab-direction/recommendation.md` § 3.
- **What this means for the owner:** the only no-footprint layer that moves with the page is the DevTools overlay. It could make the *outline* smoother than today's helper window (one frame behind instead of hidden for 150 ms), but it cannot draw or catch clicks on the *bubble*. A no-footprint design would therefore need the bubble somewhere that does not move with the element (for example in Erfana's own toolbar or pick row), or would have to accept that it lags. That is a design decision for the owner, not something a better API fixes.

## How the DevTools overlay works (primary source)

| Fact | Source |
|---|---|
| The overlay is a **separate, non-ordinary `Page`** with its own document and script context (`Page::CreateNonOrdinary`, its HTML/JS from `IDR_INSPECT_TOOL_MAIN_JS`). Page scripts cannot reach it. | `third_party/blink/renderer/core/inspector/inspector_overlay_agent.cc` `LoadOverlayPageResource` ≈ l.1542–1610 |
| It is painted into the inspected frame as a `FrameOverlay` → `cc::PictureLayer`, recorded as a foreign layer in the **root property tree state**, i.e. in viewport space, *not* attached to the page's scroll node. | same file, `InspectorPageOverlayDelegate` l.398–440; `core/frame/frame_overlay.cc` `DefaultPropertyTreeState` |
| The layer is **not hit-testable** (`layer_->SetHitTestable(false)`), so it never takes input. | `inspector_overlay_agent.cc:406` |
| It is repainted on **every main-thread lifecycle** (`FrameOverlay::UpdatePrePaint` invalidates each time), and the tools recompute geometry from the node's current layout (`FrameQuadToViewport`). | `frame_overlay.cc` `UpdatePrePaint`; `inspector_highlight.cc` `BuildContainerQueryContainerInfo` ≈ l.2884–2935 |
| Persistent overlays are skipped **while a scroll gesture is active**: `// Skip drawing persistent_tool_ on page scroll.` – the flag comes from the compositor's commit data (`is_scroll_active`). | `inspector_overlay_agent.cc:1471`; `core/frame/web_frame_widget_impl.cc` `UpdateCompositorScrollState` ≈ l.1680–1686 |
| `NodeHighlightTool::HideOnMouseMove()` returns true; on a mouse move the agent calls `PickTheRightTool()`, which drops it. `QuadHighlightTool` and `PersistentTool` do not hide. | `inspect_tools.cc` l.417–431, 525–535; `inspector_overlay_agent.cc` `HandleInputEvent` l.1344–1394 |
| Input reaches the overlay's own page only for tools with `ForwardEventsToOverlay()`: isolated-element resizers, view-size, paused-in-debugger. Highlight tools return false. There is no protocol event for "user clicked my shape". | `inspect_tools.cc` l.379, 417, 525; Overlay.pdl events (`inspectNodeRequested`, `nodeHighlightRequested`, `screenshotRequested`, `inspectModeCanceled`, …) |
| `PersistentTool::Dispatch` (isolated-element resize) **sets the element's inline style** – it writes to the page. | `inspect_tools.cc` l.580–620 |
| `Overlay.enable` calls `SetNeedsUnbufferedInput(true)`: while the domain is on, input is not aligned to animation frames. The page can measure this as event timing (inferred: it changes when coalesced pointer/mouse events arrive). Erfana already enables Overlay during pick (ADR 0007 decision 2), so this is not new. | `inspector_overlay_agent.cc` `enable()` l.595–606 |
| `setShowInspectedElementAnchor` (new in the 2026 protocol) only creates the persistent tool and draws nothing yet on main. | `inspector_overlay_agent.cc` l.1162–1172; `Overlay.pdl` `InspectedElementAnchorConfig` |
| Shapes available: `HighlightConfig` fills (content/padding/border/margin), `showInfo` (the engine's fixed tag/size tooltip), `LineStyle` = colour + solid/dashed/dotted, `BoxStyle` = fill/hatch. Nothing takes free-form content, text or icons. | `Overlay.pdl` (https://raw.githubusercontent.com/ChromeDevTools/devtools-protocol/master/pdl/domains/Overlay.pdl, fetched 2026-12-17) l.96–190, 275–301 |

**Why the overlay trails by one frame (inferred from the source plus the measurement):** wheel scrolling is applied on the compositor thread first. The overlay layer sits in viewport space and is redrawn only when the main thread runs its next lifecycle with the new scroll offset. So the content moves in frame N and the overlay catches up in frame N+1. Chromium's own answer for persistent overlays was to hide them during the gesture rather than show them trailing.

## Measurements (this Mac, Electron 44.9.3, 2026-12-17)

Probe scripts: `/Users/marcinobel/Projects/erfana/.local/select-outline-without-page-injection/raw/isolated-render-layers-probe/` (`lag.js`, `mm.js`, `hl.js`, `main.js`, `lag-nothread.js`). The page has a 200×100 green box at y=300. The overlay is magenta. Input is `webContents.sendInputEvent` wheel steps of 20 px, about 16 ms apart, with `capturePage` after each step (the capture includes the engine overlay, as ADR 0007's commit-8 probe found).

| Test | Result (overlay top / content top, px, per captured frame) | Reading |
|---|---|---|
| `highlightNode`, idle page | `[299,295] [290,282] [282,273] [273,262] … [33,13] [13,0]` | Follows scrolling; each frame the overlay sits where the content was one frame earlier: a **one-frame trail** of 4–21 px |
| `highlightNode`, page main thread busy (40 ms spins) | same pattern, a few repeated frames | Still a one-frame trail; it does not get much worse with a busy page (inferred: the overlay paint shares the main thread's lifecycle) |
| `highlightNode` with `--disable-threaded-scrolling` | identical pattern | The switch does not remove the trail |
| `setShowContainerQueryOverlays` during the wheel gesture | overlay `-1` (absent) in every frame | **Hidden for the whole gesture**, as the source says |
| container-query overlay after the gesture, after a mouse move, after `hideHighlight` | top 200 after a 100 px scroll; stays | Follows the element once scrolling stops; survives mouse moves and `hideHighlight` |
| `highlightNode` then one mouse move | 300 → `-1` | **Mouse move removes it** |
| `highlightQuad` then a mouse move, then a 100 px wheel | 300 → 300 → 300 | Survives the move; **does not follow scrolling** |
| Page-side observation during every test above | MutationObserver count 0, `document.styleSheets.length` 0, `<html>` children 2, `CSS.highlights.size` 0 | No trace the page can see |
| Custom Highlight registered in isolated world 999 + `insertCSS('::highlight(erf){…}', {cssOrigin:'user'})` | page reads `size:1`, `names:["erf"]`, `highlightsFromPoint(20,20).length:1`, computed `::highlight(erf)` background `rgb(255, 0, 255)`; `styleSheets` 0 | **The page sees the highlight and its style** |

Caveats: `sendInputEvent` and `capturePage` are not real OS input and not the presented frame. A trace (`performance_start_trace`) or a screen recording on a 120 Hz display would confirm the one-frame figure. Not tested on Windows or Linux.

## Candidate by candidate

| Candidate | Page can observe? | Changes behaviour? | Border + bubble? | Follows scroll for free? | Clicks reach Erfana? | Verdict |
|---|---|---|---|---|---|---|
| `Overlay.highlightNode` | No (separate page, no DOM) – measured | Only input timing while Overlay is enabled (already true today); `SetNeedsDevtoolsInfo` on the node's layout object (internal) | Filled boxes per box-model area; outline only through the element's own CSS border width; fixed engine tooltip, no "…" bubble | Yes, **one frame behind** – measured | No (not hit-testable) | Hover outline only, if re-sent after each mouse move; one-frame trail |
| `Overlay.setShowContainerQueryOverlays` (used as a generic persistent outline) | No | Same as above | One-colour solid/dashed/dotted line around the **content box** (not the border box); no bubble | **No – hidden during scroll gestures**; correct when scrolling stops | No | Better "selected" outline than `highlightNode` (persistent, many at once), but blinks out while scrolling |
| `setShowGridOverlays` / `FlexOverlays` / `ScrollSnapOverlays` | No | Same | Only for grid / flex / scroll-snap containers | Same as container query (persistent tool) | No | Reject (wrong element types) |
| `highlightQuad` / `highlightRect` (today's fallback) | No | Same | Quad fill + outline; no bubble | **No** – measured | No | Reject for scrolling |
| `setShowHinge` | No | No | Rectangle with fill and outline at fixed viewport coordinates | No | No | Reject |
| `setShowIsolatedElements` | Partly: resizing **writes inline style to the element** | Yes, when its handles are dragged | Mask + resize handles | Same persistent-tool rules | Only into its own resize logic | Reject |
| `setPausedInDebuggerMessage` | No | Needs the page paused in the debugger | Fixed "Paused" pill with resume/step buttons | n/a | Only for its own buttons | Reject (proves the overlay *can* take clicks, but only for Chromium's built-in tools) |
| Paint flashing / debug borders / hit-test borders / FPS / web vitals (`setShowPaintRects`, `setShowDebugBorders`, …) | No | Paint flashing forces repaints (inferred) | Global and automatic; cannot be aimed at one element | n/a | No | Reject |
| CSS Custom Highlight API (`CSS.highlights` from an isolated world) | **Yes** – registry is one per window (`HighlightRegistry::From(LocalDOMWindow&)`, `core/highlight/highlight_registry.cc:73`); measured | It shares the page's registry and highlight priority, and a page that clears `CSS.highlights` clears ours (inferred from the shared registry) | Text colour, background, decoration and shadow on text runs only (https://developer.mozilla.org/en-US/docs/Web/CSS/::highlight, fetched 2026-12-17); no border, no bubble | Yes (painted with the content) | No | Reject |
| View Transitions | Yes (`document.startViewTransition`, `:active-view-transition`, `::view-transition` pseudo-tree) | Yes: it pauses rendering while capturing and animates the page | Only snapshots of page content | n/a | No | Reject |
| Document Picture-in-Picture | Yes (`documentPictureInPicture.window`, needs user activation in the page) | Opens a page-owned window | A separate always-on-top window, not over the element | No | Into a page-owned document | Reject |
| Electron offscreen rendering + own compositing | No (same page) | Yes for the user: no native widgets or accessibility, and IME gaps (see `.local/browser-tab-direction/recommendation.md` § 3) | Yes, anything (Erfana draws it) | **No**: `paint` / shared-texture frames carry `captureUpdateRect`, `regionCaptureRect`, `sourceSize`, `frameCount` and no scroll offset (https://www.electronjs.org/docs/latest/api/structures/offscreen-shared-texture, fetched 2026-12-17), so the element's position per frame is still a guess from CDP reads | Yes (Erfana owns input) | Reject for Select; does not remove the lag |
| CDP `Page.startScreencast` (frame metadata does include `scrollOffsetX/Y`) | No | Same as a second rendering path | Yes, drawn by Erfana | Window scroll only; inner scrollers are not covered (inferred) | Yes | Reject: the measured 62–79 ms click-to-picture already ruled it out (recommendation.md § 3) |

## Fit with `<webview>` and Surface Embed

- **The DevTools overlay is per renderer frame.** It works for any `WebContents` Erfana attaches a debugger to: a `<webview>` guest has its own `webContents.debugger`. Out-of-process iframes get their own overlay through the flattened child sessions, as today (ADR 0007 decision 1). Caveat: the `<webview>` crash with the debugger attached (electron#53819) is not shown fixed (recommendation.md § 3).
- **Surface Embed changes nothing here.** The overlay is painted inside the guest renderer's compositor frame, so it travels with the page whichever way the frame is embedded (inferred).
- **What `<webview>` adds:** Erfana's own HTML can sit over the guest. A bubble drawn by Erfana there is still positioned from CDP reads, so it still trails a compositor scroll. The engine outline (one frame behind) plus an Erfana bubble (several frames behind) would visibly drift apart while scrolling (inferred).

## What would actually be needed for zero lag without touching the page (inferred)

To be glued with zero lag, the drawing must be in the page's compositor frame **and attached to the element's scroll node**. In Chromium today only page content (DOM or CSS) is attached that way. The DevTools overlay is deliberately attached to the root (viewport) instead. Getting a non-DOM layer onto the element's scroll node would need a Chromium change: for example, an overlay tool that records its layer under the target's scroll/transform property-tree node, plus a hit-test region reported back over CDP. That is the fork path recommendation.md § 3 already rejects. Filing it upstream as a DevTools feature request ("persistent node outline that scrolls with the node and is not hidden on scroll") is cheap, but the date it would land is unknown.

## Suggested next probes (not done)

1. A trace or 120 Hz screen recording to confirm the one-frame trail with real trackpad input on macOS, and to measure it on Windows and Linux X11.
2. `highlightNode` re-sent from `before-mouse-event` on each move: measure the flicker (one frame or more?) with the 025-NFR-004 bench `e2e/browser-pick-highlight.bench.ts`.
3. Whether the container-query overlay's "hidden while scrolling" also applies to scrollbar drags and keyboard scrolling. It is driven by `is_scroll_active` in the commit data, so it is probably the same (inferred).
