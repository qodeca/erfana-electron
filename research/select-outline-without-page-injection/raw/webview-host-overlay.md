# Candidate: webview-host-overlay – can Erfana's own DOM overlay follow a `<webview>` / Surface Embed guest's scroll exactly?

**Date:** 2026-12-17 · **Scope:** research only, nothing in `src/` changed · **Verdict:** **reject** as the answer to "follows scroll with no lag or jump"; worth keeping as the *drawing surface* for the bubble at rest (see § 7)

## 1. Bottom line

- **No.** With the page inside Erfana's own window (`<webview>` today, Surface Embed later), Erfana's overlay and the page are still drawn by **two different processes**. The page scrolls on its own compositor thread (the page process's drawing thread); Erfana learns the new scroll position only afterwards, by a message. The display compositor (viz – the GPU-process part that stitches every process's picture into the window) shows the newest picture of each process, with no rule that "this overlay frame belongs to that page frame". So the outline trails the content by at least one frame (inferred: typically 1–3 frames, 16–50 ms at 60 Hz) and can jump on fling (fast flick) scrolling – the same symptom as today's see-through window, only smaller.
- **No web feature ties a host element to content in another document.** Scroll-driven animations need a scroller *in the same document*; anchor positioning resolves names in the *same tree*. Neither can see into an `<iframe>`, a `<webview>` guest or a Surface Embed `<embed>`.
- **Surface Embed adds nothing for scroll.** Its whole channel is: show the child's surface, route input and focus, and sync *size* changes. There is no scroll channel – by design it "only bridges the visual layer".
- **Chromium's own DevTools gives up on the same problem**: its highlight is drawn by the page's process, outside the DOM, yet it is still painted on the page's main thread in viewport space, and Chromium **skips drawing persistent overlays while the page is scrolling**.
- **What everyone else does:** VS Code (Dec 2026) uses Chromium's DevTools overlay for hover and a **closed-shadow-root node injected into the page** for the persistent highlight – the same as Erfana's U19 quick fix. Responsively uses only the DevTools overlay (inspect mode). Polypane built its own inspector (implementation not public). I found nothing about Sizzy's implementation.

## 2. Why a host overlay cannot be scroll-locked to the guest (mechanism, with sources)

### 2.1 Two processes, two independent frames

| Step | Who | Source |
|---|---|---|
| Wheel / touch scroll applied | Guest renderer's compositor thread (threaded scrolling); the main thread hears of it later at commit | `third_party/blink/renderer/core/frame/web_frame_widget_impl.cc:1597` (Chromium 155.0.8046.0, local copy in `.local/downloads/electron-surface-embed-pr54314/source/chromium-src/`) – `UpdateCompositorScrollState` gets `is_scroll_active` from `commit_data`, i.e. after the compositor already scrolled |
| Guest picture submitted | Guest's own CompositorFrame to viz | `components/surface_embed/guest_view_vs_surface_embed.md` (same tree): "The child frame posts its Compositor frame sink/surface to the plugin's `cc::SurfaceLayer`" |
| Host page embeds it | Host renderer holds a `cc::SurfaceLayer` that *references* the child surface; it does not see its contents or scroll | same file, lines ~27–33 and ~108–112 |
| Final window picture | viz `SurfaceAggregator` merges the latest active frame of each surface | https://chromium.googlesource.com/chromium/src/+/lkgr-android-internal/components/viz/service/display/surface_aggregator.h ; https://chromium.org/developers/design-documents/chromium-graphics/surfaces |

The only cross-process "these frames belong together" mechanism in viz is **surface synchronization**: when the embedder allocates a new `LocalSurfaceId` (size, scale or similar visual-property change), viz holds the embedder's frame until the child produces a frame for that id or a deadline passes (https://chromium.googlesource.com/chromium/src/+/95a23eca14803c1cacae7cc1dd6748d5bb2d3f9c/components/viz/service/frame_sinks/surface_synchronization_unittest.cc ; deadline handling in `components/viz/service/surfaces/surface.cc`). This is why Surface Embed passed the 0-of-38 resize test (`.local/browser-tab-direction/surface-embed-macos-test.md` check 4). **Scrolling does not allocate a new `LocalSurfaceId`**, so there is no synchronization for it. Forcing a new id on every scroll step would mean a visual-property change per frame – the page would see resize-like updates (inferred; not tested, and it would violate the "no behaviour change" rule anyway).

### 2.2 Surface Embed has no scroll channel

`components/surface_embed/common/surface_embed.mojom` (Chromium 155.0.8046.0, Electron PR #54314 build) – the renderer-side interface has exactly: `SetFrameSinkId`, `UpdateLocalSurfaceIdFromChild` (size), `ChildProcessGone`, `RequestFocusOnEmbedElement`, `AdvanceFocusFromEmbedElement`. The README: "intentionally excludes the scripting and other communication channels" (`components/surface_embed/README.md:8–11`). `guest_view_vs_surface_embed.md` § 3: "The interaction is solely visual and input-focused." Grep for `scroll` in the mojom and `content/public/browser/surface_embed_connector.h`: no hits.

### 2.3 Classic `<webview>` (stock Electron 44) is no better

The stock guest is attached through cross-process frame primitives (`RenderFrameProxyHost` / `blink::RemoteFrame`; `guest_view_vs_surface_embed.md` § 3). A parent's `RemoteFrame` gets no scroll offset from the child; information flows parent → child (viewport intersection), not child → parent (inferred from the OOPIF design; not re-verified in source here). And the stock build already lagged one step behind on *resize* (17 of 39 captures, `surface-embed-macos-test.md` check 4), so it will not do better on scroll.

### 2.4 Fastest way the host could learn the guest's scroll – still asynchronous

| Channel | Latency (inferred) | Notes |
|---|---|---|
| `RenderFrameMetadata.root_scroll_offset` (sent with every guest compositor frame when frequency is `kAllUpdates`) | Same frame reaches viz and browser in parallel; the host then needs its own next frame → ≥1 frame behind | `cc/trees/render_frame_metadata.h:101`; `content/browser/renderer_host/render_frame_metadata_provider_impl.cc:65` (`UpdateRootScrollOffsetUpdateFrequency`). Root scroller only, not inner scrollers. **Not exposed by Electron**; DevTools uses it for `Page.screencastFrame` metadata (`content/browser/devtools/protocol/page_handler.cc:197–220`) – a screencast is far too heavy |
| CDP polling / events (`Runtime.evaluate` in an isolated world, `DOM.getBoxModel`) | Main-thread round trip, 1–3+ frames | What Erfana does today (`src/main/services/browser/pick/pickSelected.ts:122`, `TRACK_MS`) |
| Isolated-world passive `scroll` listener + IPC | `scroll` fires at the next animation frame on the main thread, after the compositor already moved the content | A passive listener does not change page behaviour, but the timing is still behind |

Every row ends with "host paints in its next frame", so none can be lag-free.

## 3. Web features that might tie host to guest – none can

| Feature | Why it does not help | Source |
|---|---|---|
| Scroll-driven animations (`ScrollTimeline`, `scroll()`, `view()`) | The timeline `source` is an `Element` and is resolved inside that element's own document (`ResolveSource` → `source->GetDocument()`); a guest's scroller is not an element of the host document | `third_party/blink/renderer/core/animation/scroll_timeline.cc:27–33` (Chromium 155); https://drafts.csswg.org/scroll-animations-1/ |
| CSS anchor positioning | Anchor names are tree-scoped; a name in one tree is not visible to another (spec note about shadow trees). An embedded page is another document – out of reach (inferred from tree scoping; the spec does not discuss frames explicitly) | https://www.w3.org/TR/css-anchor-position-1/ ; https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_anchor_positioning/Using |
| CSS custom highlights (`::highlight`) | Draws in the *page's* document, needs a stylesheet there and registers in a page-visible `CSS.highlights` – both are page changes | (out of scope for this candidate – another candidate) |
| `position: sticky`/`fixed` tricks in the host | The host's scroll is not the guest's scroll; host CSS cannot follow a scroller it does not own | — |

## 4. Variants that *could* lock overlay and content together, and why they are out

| Variant | How | Why rejected |
|---|---|---|
| **Host owns the scroll** – make the guest viewport as tall as the whole document, put the `<webview>` in a host scroller, overlay as a sibling | One compositor (the host's) scrolls both → perfect lock | The page sees a different viewport: `innerHeight`, `100vh`, `position: fixed` headers, `IntersectionObserver` lazy-loading and infinite scroll all change. Directly breaks the owner's "no behaviour change" rule. Also re-lays-out the page on entering Select mode |
| **Host fakes the scroll** – while Select is on, catch wheel events in the host, move the `<webview>` with a CSS `translate` together with the overlay, and hand the real scroll to the page when the wheel stops | Same host frame moves both | Uncovered blank area (the guest only drew its viewport), and the hand-over (translate back + real scroll) is two processes again → a one-frame jump exactly at the end. The page also stops getting its own wheel/scroll events while it is being faked – observable. `translate` does not resize the Surface Embed guest (`surface-embed-macos-test.md` check 5), so the move itself is cheap |
| **Surface synchronization abuse** – new `LocalSurfaceId` per scroll step | viz would hold host frame until the guest's matching frame | No public hook; each id change is a visual-property update the page process sees; would throttle scroll to the slower of two processes (inferred) |
| **Chromium DevTools overlay** (`Overlay.highlightQuad`) | Drawn by the page process, not in the DOM | Painted on the page's **main thread** in **viewport space** (`FrameOverlay::DefaultPropertyTreeState` is the root state, no scroll translation – `third_party/blink/renderer/core/frame/frame_overlay.cc:~100–110`), and Chromium itself **skips persistent overlays while scrolling** (`inspector_overlay_agent.cc:1469–1476`, comment "Skip drawing persistent_tool_ on page scroll"). Erfana already uses it as a fallback (`src/main/services/browser/pick/pickHighlight.ts:18–22`). Separate candidate |

## 5. How other tools draw highlights over embedded pages

| Tool | Embedding | Highlight | Touches page DOM? | Source |
|---|---|---|---|---|
| **VS Code integrated browser** (main, last change 2026-12-03, commit `db3bca93`) | `WebContentsView` | Hover/pick: CDP `Overlay.setInspectMode` (engine overlay). Persistent highlight and comments: preload creates a `div` with `position:absolute`, `z-index:2147483647`, `pointer-events:none` and a **closed shadow root**, appended to the page | **Yes** for the persistent mark | `src/vs/platform/browserView/electron-main/browserViewFrameInspector.ts` (lines ~226–278, ~396–402); `src/vs/platform/browserView/electron-browser/preload-browserView.ts:460–463` (https://github.com/microsoft/vscode) |
| **Responsively App** (main, last change 2026-11-22, commit `76a197b7`) | `<webview>` | CDP `Overlay.setInspectMode` + `Overlay.inspectNodeRequested` only | No (engine overlay) | `desktop-app/src/main/devtools/index.ts:61–156` (https://github.com/responsively-org/responsively-app) |
| **Polypane** | Chromium/Electron panes | Own element inspector ("Chromium devtools … never developed to support multiple panes, so we built our own"); Chromium's tooltip optional | Not public – inferred to run code in the page, since it syncs selection across panes | https://polypane.app/docs/elements-panel/ ; https://polypane.app/blog/polypane-3-1-new-elements-panel/ |
| **Sizzy** | Electron webviews | I did not find implementation details | Unknown | — |

Pattern: **nobody** draws a scroll-locked persistent highlight from outside the page. Tools either accept the engine overlay (which itself drops out during scroll) or inject a node – which is what the owner has ruled out.

## 6. Answers to the brief's specific questions

| Question | Answer |
|---|---|
| Can Erfana's DOM overlay follow the guest's scroll exactly with `<webview>`/Surface Embed? | No – two independent compositor frames, no scroll sync in viz (§ 2) |
| Can the embedder get scroll offsets synchronously (CDP, scroll timeline, cross-process scroll-linked animation)? | No synchronous path exists. Fastest async path is per-frame `root_scroll_offset` metadata, not exposed in Electron and still ≥1 frame late (§ 2.4). Scroll timelines are same-document only (§ 3) |
| Any scroll-driven animation / anchor positioning that ties host overlay to guest content? | No (§ 3) |
| How do VS Code / Responsively / Polypane / Sizzy do it? | Engine overlay (DevTools) or an injected node; none is scroll-locked from outside (§ 5) |

## 7. What the webview move *does* give Select mode (so the candidate is not wasted)

- The bubble and the hover outline become **ordinary Erfana DOM** over the page: no see-through child window, no Wayland special case, clicks on the bubble land in Erfana by normal hit-testing (`surface-embed-macos-test.md` check 3: overlay got 1 click, guest 0), and menus/find bar cover it naturally.
- Overlay stays glued during **panel resize** on Surface Embed (size changes *are* synchronized).
- At rest the overlay is exact; during scroll it trails by the async latency. A workable owner-acceptable behaviour (inferred) is Chromium's own: **hide the mark while the page scrolls, show it again when scrolling stops** – Erfana's hover already does this (`src/main/services/browser/pick/pickHover.ts:10`). That removes the "jump" but not the gap during scroll; it does not meet "follows scrolling".

## 8. Verdict

**Reject** for the stated goal (lag-free, jump-free scroll following with zero page involvement). The limit is architectural in Chromium (separate compositor frames, no scroll sync), not an Electron gap, and Surface Embed does not change it. Keep `<webview>`/Surface Embed for its other benefits; pair it with "hide during scroll, show at rest" if the owner accepts that, or with an in-page drawing method if the owner revisits the no-injection rule.

## 9. Not verified here

- No lag measurement was run; the 1–3 frame figure is inferred from the pipeline. A probe in the existing test app (`.local/downloads/electron-surface-embed-pr54314/probe-app/`) could measure it by recording host overlay position vs guest content per captured frame during a fling.
- OOPIF parent-side scroll information was not re-read in source (§ 2.3 is inferred from the design).
- Sizzy's method.
