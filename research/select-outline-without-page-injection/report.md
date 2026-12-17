# Select outline without touching the page – findings and recommendation

**Date:** 2026-12-17 · **Question (owner):** can Erfana draw the Select mode outline, hover outline and "…" bubble so that they follow scrolling with no lag or jump, without putting anything into the website or changing how it behaves, while bubble clicks still reach Erfana? · **Scope:** research and probes only; nothing in `src/` was changed.

## 1. Executive summary

**Bottom line: with stock Electron, no. Nothing outside the page can follow a scroll in the same frame.** You can have "nothing in the page" or "glued while scrolling", not both. The one technical way to get both is a small change to Chromium itself. Erfana would then have to carry that change in its own Electron build.

**Recommended now: "hide while scrolling".** Draw the outline and bubble outside the page, as before U19. Hide them the moment the page starts to move, and show them again in the new place once it stops. Chromium's own DevTools handles its persistent highlights the same way.

| Condition | Recommended way ("hide while scrolling") | Chromium change (option for later) | Today's U19 (in-page node) |
|---|---|---|---|
| Nothing in the page | **Yes** | **Yes** (inferred – not built) | No |
| No lag, no jump | **Yes, in the sense that nothing trails or slides**; the outline is simply absent during the scroll and reappears about 0.15–0.3 s after it stops (inferred from today's settle timers) | **Yes** – glued during the scroll (inferred from a Chromium precedent; not built or measured) | Yes |
| Outline visible *while* scrolling | **No** | Yes | Yes |
| Bubble clicks reach Erfana, not the page | Yes (existing click router) | Yes | Yes |
| Cost | Small – about 2–4 days, mostly reusing code that already exists (inferred) | Large – a Chromium patch kept up to date on every Electron update (inferred: weeks to build, plus ongoing upkeep) | Already built |

- **What the page can still notice with the recommended way:** no DOM change, no style change from the outline, and no event it would not otherwise get. What remains is only timing (Erfana reads element positions through its debugging connection) and Select mode's existing deliberate changes: the default cursor, focus emulation, swallowed clicks and the freeze. All of these predate this question.
- **Main risk:** you may find a missing outline during scrolling less acceptable than U19's glued one. That is a product judgement, so check it in UAT before deleting U19.
- **Rejected:** the DevTools highlight that the probe tested ("CDP overlay"). It leaves the page untouched, but it trails by one frame on user scrolls and can trail by 3–6 frames on busy pages. It can only draw a thin dashed line or a filled box, which is not Erfana's decided outline, and it cannot draw a bubble.
- **Moving to `<webview>` or Surface Embed does not fix scroll lag.** The page and Erfana are still drawn by two separate processes. The move does make the bubble ordinary Erfana UI instead of a see-through window, which is simpler.

**Decisions for you:**

| # | Decision | Recommended |
|---|---|---|
| D1 | Accept "hidden while scrolling, back at rest" in place of "glued while scrolling" | **Yes** – it is the only way that meets "nothing in the page" without changing Chromium |
| D2 | Remove the U19 in-page mark once D1 passes UAT | **Yes** – it breaks ADR 0007, 025-FR-054 and 025-NFR-001 |
| D3 | Fund a Chromium patch for a truly glued outline | **Not now** – it goes against the "no fork" recommendation in `.local/browser-tab-direction/recommendation.md`; reconsider only if Erfana ends up shipping a patched Electron anyway (Surface Embed) |
| D4 | File an upstream Chromium feature request for "an outline that stays on its element while scrolling and is never hidden" | **Yes** – it costs little, though there is no date for when it would land |
| D5 | Write down the definition of "does not change page behaviour" (structure, style, events = strict; timing = no worse than today) | **Yes** – this lets every future option be judged against the same rule (`raw/detectability-and-risk.md` § 2) |

## 2. Adversarial review – what holds and what does not

I tried to refute the key claims against the sources, the probe code (`probe/main.js`), its raw output (`probe/out/*.json`) and the screenshots.

| Claim | Verdict | Why |
|---|---|---|
| The CDP overlay does not touch the page | **Holds, for structure, style and events** | Probe: 0 new `MutationObserver` records, 8 nodes, `outerHTML` 2053 bytes, 477-property style hash and `scrollWidth/Height` 800/6000 all unchanged, `elementFromPoint` still finds the box. Source: the overlay is a separate internal page on a non-hit-testable layer (`inspector_overlay_agent.cc:398-402, 1545-1576` at 152.0.7977.167) |
| …and leaves no trace at all | **Too strong** | `Overlay.enable` switches the page to unbuffered input, so a page can count more `mousemove` events per frame (`:602`). The overlay also builds an accessibility tree and repaints on the page's main thread. Both show up only as timing. Erfana already enables `Overlay` in Select mode, so this is not new, but the claim should read "no structural trace" |
| The overlay lags exactly one frame | **Partly holds** | The probe shows a lag equal to one *capture* interval (18–21 px), not one display frame: at 0.36 px/ms that is about 1.5 frames at 30 Hz. The `desktopCapturer` OS recording in `raw/compositor-sync.md` is frame-accurate and gives 1.0 frame idle. **Use "at least one frame" as the safe figure** |
| A busy page does not make it worse | **Refuted** | `raw/isolated-render-layers.md` says so, but it captured after each wheel step, which waits for the main thread, so it could not see the lag. The OS recording in `raw/compositor-sync.md` measured **3–6 frames, moving in steps (a jump)** on a page whose main thread was two-thirds busy. Real sites with ads and frameworks look like the busy case |
| `highlightSourceOrder` draws a solid 2 px outline | **Refuted** | `raw/cdp-overlay.md` inferred this from front-end code. The screenshots show a thin dashed line (`probe-shots/view-so-wheel-page-mid8.png`, `view-so-script-rest.png`) |
| Script scrolls do not lag | **Holds, but does not help** | 0 px in 50/50 frames on both hosts. Users scroll with the wheel or trackpad, which runs on the compositor thread |
| `<webview>` changes nothing for the overlay | **Holds** | 18–20 px median on both hosts, in page and host captures |
| The bubble needs an unmatched `mouseup` fix | **Not a production gap** | The probe guard swallowed only `mouseDown`. Erfana's real router (`src/main/services/browser/input/browserMouseRouter.ts:14-23`) already drops the release of every dropped press in Select mode |
| Nothing outside the page can be frame-exact | **Holds for stock Chromium** | Every surface outside the page is a separate compositor client. viz joins the latest frame of each client without matching them (`surface_aggregator.cc:677, 697`). On desktop the browser process gets no compositor scroll offset (`render_frame_metadata_observer_impl.cc:90-95`). Surface Embed has no scroll channel (`surface_embed.mojom`). I found no way around this in the five raw reports or the sources they cite |
| A non-DOM, glued drawing is possible with a Chromium patch | **Plausible, unproven** | Precedent: the tap highlight records its layer in the element's own property-tree state (`link_highlight_impl.cc:358-362`), so the compositor scrolls it with the content. Not built or measured |

**A candidate the raw reports did not cover**, which I checked and rejected:

- **User-origin style sheet** (`insertCSS(..., { cssOrigin: 'user' })`) giving the selected element an `outline`. It is painted with the element, so it is glued, and the page cannot see it in `document.styleSheets`. But `getComputedStyle(el).outline` changes, which is a style change the page can read. It also cannot draw a bubble, and the outline is clipped by the element's ancestors. **Rejected** under the "no style changes" rule (inferred – not probed).

**Conclusion of the review:** "does not touch the page" holds for structure, style and events, with timing traces left over. "No lag" is **not** achievable from outside the page in stock Chromium. Every option that keeps the page untouched either trails during the scroll or hides during it.

## 3. Comparison of candidates

| Candidate | Touches page? | Lag during user scroll | Bubble possible? | Bubble clicks | `<webview>` / Surface Embed future | Effort | Verdict |
|---|---|---|---|---|---|---|---|
| **U19 in-page node** (`pickPageMark.ts`) | **Yes** – a DOM node, inline styles, possible `toggle` events, recorded by session-replay tools | None (glued) | Yes | Main router | Works | Built | Reject (owner rule) |
| **Band window, tracking** (today's fallback, `pickBand.ts`, `pickSelected.ts`) | No | 1–2 frames idle, 4–7 when busy – trails and jumps | Yes | Main router | Becomes host DOM; same lag | Built | Reject as is |
| **Band or host overlay, hide while scrolling** (recommended) | No | None visible – absent while moving, back at rest | Yes (at rest) | Main router | Works the same; simpler with host DOM | Small | **Recommend** |
| **CDP overlay `highlightSourceOrder`** | No (timing only) | ≥1 frame idle, 3–6 busy | No | Not hit-testable | Same on both (measured) | Small | Reject – dashed line, trails |
| **CDP overlay `highlightNode`** | No (timing only) | ≥1 frame idle, 3–6 busy | Engine label only; fixed content; disappears on mouse move | No | Same | Small | Reject – filled box, not an outline |
| **CDP persistent overlays** (container query and similar) | No | Hidden for the whole scroll (2 of 31 frames drawn) | No | No | Same | Small | Reject – same result as hiding, with the wrong look |
| **Host DOM over `<webview>` + fast position reads** (`getContentQuads` polling, screencast scroll offset) | No | 1–2 frames idle; 4–7 polled or 1 via screencast when busy | Yes | Host, but must stay pass-through (see § 5) | Needs `<webview>` | Medium | Reject for "no lag" |
| **Wheel prediction** (move the overlay by the wheel delta before the page draws) | No | ~0 on average, jumps on every misprediction | Yes | Main router | Works | Medium–high | Reject – it causes the jump we are trying to remove |
| **CSS custom highlight from an isolated world** | **Yes** – `CSS.highlights` visible to the page (measured) | None | No | – | – | – | Reject |
| **User-origin outline style sheet** | **Yes** – computed style changes | None | No | – | Works | Small | Reject |
| **Off-screen rendering + own compositing** | No | Still a guess per frame; no scroll offset in frames | Yes | Erfana | Conflicts with the tab direction | High | Reject |
| **Chromium patch: highlight layer in the element's property tree** | No (inferred) | **None** (inferred) | Yes, as a second layer; clicks via main | Main router | Needs a patched Electron | High + upkeep | Option for later (D3) |

## 4. Probe results with numbers

Setup: stock Electron 44.9.3 / Chromium 152.0.7977.167, macOS, one 30 Hz display, load average 120–165, 11 configurations on a `WebContentsView` and a `<webview>` guest. Full detail: `probe-results.md`.

| Measurement | WebContentsView | `<webview>` |
|---|---|---|
| Outline lag, wheel scroll (median / max, px per capture) | 19 / 20 | 18 / 19 (page), 19 / 20 (host window) |
| Outline lag, gesture scroll | 20 / 21 | – |
| Filled-box lag, wheel | 18 / 20 | 19 / 20 (page), 20 / 21 (host) |
| Outline lag, page-script (rAF) scroll | 0 / 0 in 51 frames | 0 / 0 in 50 frames |
| Real macOS window captures | trails of 23 px seen (4 frames) | trails of 24 px seen (3 frames) |
| Content step per capture | 18–20 px | 16–19 px |

| From other probes (`raw/compositor-sync.md`, OS recording, 30 Hz, 800 px/s) | Lag in frames, idle page | Lag in frames, busy page |
|---|---|---|
| Engine overlay (`highlightNode`) | 1.0 | 3–6, in steps (jumps) |
| Host element from `getContentQuads` polling | 1–2 | 4–7 |
| Host element from screencast scroll offset | 2 (some frames 1) | 1 |

| Page-side check | Before | After overlay, scroll and clicks |
|---|---|---|
| New `MutationObserver` records | – | 0 |
| Node count | 8 | 8 |
| `outerHTML` length | 2053 | 2053 |
| Computed-style hash (477 properties) | same | same |
| `scrollWidth` / `scrollHeight` | 800 / 6000 | 800 / 6000 |
| `document.styleSheets.length` | 0 | 0 |
| `elementFromPoint` in the box | box | box |

| Bubble attempt | Result |
|---|---|
| Second marker (`highlightRect`) next to the outline | Replaced the outline (0 outline pixels in 27–29 frames); stayed fixed in the viewport |
| Engine info label | Followed with the same trail; fixed content; removed by the next mouse move |
| Persistent border + node highlight | Border missing in 29 of 31 frames during the scroll |
| Bubble press guard (`before-mouse-event`) | Down swallowed (1); the probe let the up through (production router drops it) |

What it looks like in practice (inferred): at 60 Hz, a 3,000 px/s trackpad fling moves 50 px per frame, so a one-frame trail is a 50 px gap. A higher refresh rate makes the gap smaller per frame but not zero.

## 5. Recommended design for Erfana

**Principle:** Erfana draws on its own surface only, never in the page. Whatever Erfana draws never takes input. Main decides what a press means using main's own geometry. While the page moves, Erfana draws nothing rather than drawing in the wrong place.

| Part | At rest | While the page scrolls | Source of position |
|---|---|---|---|
| Hover outline | Drawn on the band (today) or host DOM over the `<webview>` (later) | Hidden at the first wheel, as `pickHover.ts` already does; back after the pointer moves and the wheel has been still for `SCROLL_SETTLE_MS` (150 ms) | CDP hit test and box read (`kReadOnly`, no hover state change) |
| Selected outline | Drawn on the same surface, in the decided Erfana style (ADR 0007 decision 6) | Hidden from the first sign of movement; shown again in the new place when `STILL_READS` (8) reads in a row find it still | `DOM.getContentQuads` / `getBoxModel` reads, every `TRACK_MS` (16 ms) while moving, `FOLLOW_MS` (500 ms) at rest |
| "…" bubble | Drawn next to the selected outline on the same surface | Hidden with the outline. A press while it is hidden is treated as a press on the page (selects), as today when the bubble is not drawn | Computed in main from the same box |
| Bubble clicks | `browserMouseRouter.ts` holds the press. Main tests it against main's own bubble rectangle (`PickSelected.bubbleAt`), drops both press and release, and opens the Select menu. The page sees neither | – | Main geometry only; the page cannot move or fake it |

**Signals that start a hide** (all seen in main, nothing added to the page):

- Wheel and trackpad events (`before-mouse-event`, `mouseWheel`).
- Scroll keys (`before-input-event`: arrows, Page Up/Down, Space, Home/End).
- A scrollbar drag. The router replays the press for drags, so main knows about it.
- **Any other movement**, such as page-script scrolls, smooth anchor jumps, animations or layout shifts. These are caught by the position reads: if the box moved between two reads, hide. This signal is one read late, so the outline may sit in the old place for up to one read (~16 ms) before it hides (inferred). This is the one remaining spot where a small jump can show.

**The surface, by host:**

| Host | Surface | Notes |
|---|---|---|
| `WebContentsView` (today) | Band child window (`pickBandWindow.ts`): no renderer, `setIgnoreMouseEvents(true)`, not focusable | Already built; Wayland keeps the engine quad fallback and no bubble |
| `<webview>` (next) | An Erfana DOM element over the guest with `pointer-events: none` | Must **not** take clicks itself: if it does, the page sees `mouseout`/`pointerleave` as the pointer reaches the bubble (`raw/detectability-and-risk.md` § 6) |
| Surface Embed (later) | Same as `<webview>` | Size changes are synchronised (resize stays glued); scrolling is not |

**Optional softening (owner taste, not recommended by default):** fade the outline out over about 80 ms instead of hiding it at once. Starting the fade also needs the first movement signal, so a short fade hides the one-read late start (inferred – needs UAT).

## 6. Migration from `pickPageMark` / `pickBand`

| Step | What changes | Files |
|---|---|---|
| 1 | Add one "page is moving" state in main, fed by wheel, scroll keys, drag and moved reads, and cleared after `STILL_READS` still reads. Hover and selected both use it | `pickHover.ts`, `pickSelected.ts`, `pickHighlight.ts` (`SCROLL_SETTLE_MS`) |
| 2 | Selected mark: draw on the band again, hide while moving, show at rest. This replaces "follow every `TRACK_MS`", which caused the trail and the jumps | `pickSelected.ts`, `pickBand.ts`, `pickBubble.ts` |
| 3 | Stop using the in-page mark. Remove `pickPageMark.ts`, `pickPageMarkScript.ts`, their tests and the conceal step in `pickCaptureTake.ts`, plus the mark functions in `cdpPickFunctions.ts` | `pickPageMark*.ts`, `pickCaptureTake.ts`, `BrowserTabPick.ts`, `cdp/cdpPickFunctions.ts` |
| 4 | Remove the "deviates from ADR 0007 decision 6" note, and confirm 025-FR-054 and 025-NFR-001 hold again | `docs/adrs/0007-*.md`, spec 025 |
| 5 | Update e2e: assert the mark is hidden during a wheel scroll and back at the new box afterwards; add the hostile-page probe (`raw/detectability-probe.html`) as a check that nothing enters the page | `e2e/pages/browser-pick-ui.page.ts`, pick e2e specs |
| 6 | With `<webview>`: swap the band for a pass-through host element; the router and hit test stay in main | `pickBandWindow.ts` → host overlay component |

Keep U19 behind a switch until step 2 passes UAT (D1), then delete it (D2).

## 7. Risks and open questions

| Risk or question | Impact | Mitigation |
|---|---|---|
| You may judge "absent during scroll" worse than "glued" | The recommendation fails UAT | Check it in UAT before deleting U19; D3 (the Chromium patch) is the only route left that keeps the page untouched |
| Late hide on movement that has no input signal | A brief stale outline (about one read) | Hide on the first moved read; tune `TRACK_MS` |
| Reappearance delay feels slow (≈ 150–280 ms, inferred from `SCROLL_SETTLE_MS` + 8 × 16 ms reads) | The mark feels laggy at the end of a scroll | Lower `STILL_READS` (for example to 3); measure |
| Momentum (inertial) scrolling after the fingers lift has no wheel events on some platforms | The mark could reappear mid-fling | Position reads keep it hidden while the box still moves |
| Nested scrollers and iframes in their own process | Detecting movement depends on box reads per frame session | Same reads as today's band; test |
| The band on Windows may trigger occlusion tracking (`visibilitychange` in the page) | A page-visible event | Inferred, not tested – probe on Windows |
| Timing traces from the CDP session (`Runtime.enable` can be detected; forced layout) | A determined page can tell a debugger is attached | Pre-existing; record it under D5 as accepted |
| The Chromium patch is unproven | D3 cost and benefit unknown | If you want it, build a one-week spike on the patched-Electron build first |

**Open questions:**

- Are there pages that scroll constantly (a carousel, a parallax page) where the mark would almost never show? Inferred: yes. In that case a "frozen" Select (the existing freeze) keeps the mark visible.
- Should keyboard focus moves that scroll the page (Tab into an off-screen element) hide the mark? Recommended: yes, by the same moved-read rule.

## 8. Method and limits

- **Read:** five raw reports (`raw/cdp-overlay.md`, `raw/compositor-sync.md`, `raw/webview-host-overlay.md`, `raw/isolated-render-layers.md`, `raw/detectability-and-risk.md`), `probe-results.md`, the probe code (`probe/main.js`, `summarize.js`, `run-matrix.sh`), two screenshots, and repo code (`pickPageMark.ts`, `pickSelected.ts`, `pickHover.ts`, `pickHighlight.ts`, `browserMouseRouter.ts`), plus the ADR 0007, spec 025 and fork lines of `.local/browser-tab-direction/recommendation.md`.
- **Chromium source:** cited by the raw reports at tag 152.0.7977.167. `raw/detectability-and-risk.md` read `main` @ `6de9677b` and did not re-check it against 152. I did not re-fetch the Chromium source myself.
- **Not tested:** 60 or 120 Hz displays, real trackpad flings, nested scrollers, iframes in their own process, Windows and Linux, Surface Embed, the "hide while scrolling" design itself, the user-origin outline style sheet and the Chromium patch.
- **Measurement limits:** the probe ran on a 30 Hz display under heavy load (capture cadence ~44 ms). Lag in pixels per capture is reliable; lag in milliseconds is not. `capturePage` is not the frame the user actually sees: it misreported a host overlay as 0 px in `raw/compositor-sync.md`. For the engine overlay it agrees with the OS recordings. The real-window captures total 7 frames.
- **Inferred claims** are marked "inferred" in the text. Nothing was committed.