# Detectability and risk – what "does not modify page behaviour" means, and how each way of drawing the Select outline measures up

Research candidate: **detectability-and-risk** (cross-cutting). Date: 2026-12-17. Erfana 0.24.x on Electron 44.9.x (Chromium 152).
Chromium source quoted from `chromium/chromium` main at commit `6de9677b` (2026-12-16), which is newer than Chromium 152 – the lines quoted are long-standing, but they are **not re-checked against the 152 branch** (inferred to be the same).

## 1. Bottom line

- **No approach is invisible to a determined page.** Even with nothing in the DOM, Erfana's CDP session (`Runtime`, `DOM`, `CSS`, `Overlay` on; `Debugger` during a freeze) and its main-world-invisible reads (forced layout, hit tests) leave **timing** traces, and `Runtime.enable` still has published detection tricks as of April 2026. So the honest target is a **tiered** definition (§ 2), not "undetectable".
- **U19 (in-page node) fails tier 1 outright**: the node is visible to `MutationObserver`, `document.documentElement.children`, `outerHTML` (so session-replay tools such as rrweb/FullStory would record and upload it), CSS structural selectors (`body:last-child` stops matching), capture-phase `toggle`/`beforetoggle` listeners (popover path), `scrollWidth` (mitigated, not removed), and frameworks that own `<html>` (React's hydration tolerance covers `<head>`/`<body>` only, not a sibling of `<body>`). It is the same technique Playwright's codegen/inspector uses (`x-pw-glass`, closed shadow root, `popover="manual"`, rAF loop) – a known, fingerprintable pattern.
- **The child-window band passes tier 1 and 2** (nothing in the DOM, no style change, no event the page would not have got anyway) – its problem is lag, not detectability. Its residual traces are the same CDP-session traces every approach shares, plus a small inferred Windows-occlusion risk (§ 5.2).
- **Rule for every future candidate (webview overlay, Surface Embed, Electron patch):** keep the two properties the band already has – (a) the drawing surface **never takes input** (pass-through), and (b) the bubble press is recognised **in main from main's own geometry** and swallowed in `before-mouse-event`. A drawing surface that takes clicks itself (an embedder DOM element over `<webview>`, a focusable native view) makes the page see `mouseout`/`pointerleave` when the cursor reaches the bubble – a new, page-observable event.
- **The engine's own `Overlay` domain draws outside the DOM** (a separate internal overlay page painted into a `FrameOverlay` layer) and is not observable to page script beyond timing – but Chromium itself **skips drawing the persistent overlay while the page scrolls**, so it does not solve lag either (§ 4.1).
- **Pre-existing behaviour changes unrelated to the outline** that already break a strict "no behaviour change" reading: the user-origin `cursor: default !important` style sheet, `Emulation.setFocusEmulationEnabled` (changes `document.hasFocus()`), dropped clicks, and the freeze (`Debugger.pause`). They are intended features, but the owner's definition should name them as accepted exceptions so a new candidate is judged against the same bar.

## 2. Proposed definition (for the owner to accept or change)

"Erfana does not modify page behaviour" =

| Tier | Rule | Test (page-side probe, § 7) |
|---|---|---|
| T1 – no structural trace | Nothing added, removed or changed in any document or shadow tree the page can reach; no attribute, inline style, style sheet visible in `document.styleSheets`, popover/top-layer entry, or focus change | `MutationObserver({subtree, childList, attributes, characterData})` on `document` stays silent; `documentElement.outerHTML` byte-identical before/after; `document.activeElement` unchanged |
| T2 – no computed or layout trace | No computed-style change on any page element, no change to `scrollWidth/scrollHeight`, `ResizeObserver`/`IntersectionObserver` entries, selector matching, hit testing (`elementFromPoint`) or accessibility tree | Poll `getComputedStyle` of sample elements, `scrollWidth`, `matches()` of structural selectors; ResizeObserver on `html`/`body`; compare `Accessibility.getFullAXTree` from the harness, not the page |
| T3 – no event trace | The page receives no event it would not have got without the outline (no extra `mouseout`, `focus`, `blur`, `visibilitychange`, `toggle`, `scroll`, `resize`) | Capture-phase listeners on `window` for every event type, diffed with outline on/off |
| T4 – no timing trace | No measurable change in frame cadence, long tasks, idle callbacks, console cost | rAF delta histogram, `requestIdleCallback` cadence, `PerformanceObserver` `long-animation-frame` / `event`; console-cost probe |

Recommendation (inferred, owner's call): require **T1–T3 strictly** for the outline and bubble; treat **T4** as "no worse than Select mode already is" (the CDP session exists anyway for hit testing and capture), because T4 cannot be met by any approach that reads element geometry while the page runs.

Owner-accepted exceptions to list explicitly (they exist today, independent of the outline): the default-cursor style sheet, focus emulation, swallowed presses, the freeze. Sources in § 5.4.

## 3. Scorecard

✔ = no trace, ✖ = trace, ~ = timing only / edge case. "Inferred" where not tested.

| Signal a page can read | U19 in-page node (`pickPageMark*.ts`) | Child-window band (`pickBandWindow.ts`) | Engine `Overlay.highlight*` (fallback) | Embedder DOM over `<webview>` (future, inferred) | Playwright inspector | Cypress runner | Chrome DevTools |
|---|---|---|---|---|---|---|---|
| `MutationObserver` / `children` / `outerHTML` | ✖ one `div` child of `<html>`, inline `!important` styles, optional `popover` attribute | ✔ | ✔ | ✔ | ✖ `x-pw-glass` in `<html>` | ✖ `div` + open shadow root in AUT `body` | ✔ |
| `querySelector`, structural CSS (`:last-child`, `html > *`) | ✖ | ✔ | ✔ | ✔ | ✖ | ✖ | ✔ |
| Shadow contents | ~ closed root: parts unreadable, but existence and host box are | ✔ | ✔ | ✔ | ~ closed (open under test) | ✖ open root | ✔ |
| `getComputedStyle` / layout of page elements | ~ host is out of flow; page's own elements unchanged; scroll size cut to avoid scrollbars (mitigated) | ✔ | ✔ | ✔ | ~ | ~ | ✔ |
| `scrollWidth/Height` | ~ re-measured each 30 frames with the node hidden – a page polling in the same window could see a flicker (inferred) | ✔ | ✔ | ✔ | ~ (`inset:0` top layer) | ~ | ✔ |
| Events (`toggle`, `beforetoggle`, focus) | ✖ in the top-layer path: `showPopover()` fires `beforetoggle`/`toggle` on the host; capture listeners on `window` see non-bubbling events | ✔ | ✔ | ✔ / ✖ if the overlay takes input (pointer leaves the page) | ✖ (popover) | ✔ inferred | ✔ |
| Pointer events at the bubble | ✔ pass-through, press swallowed in main | ✔ same | n/a | ✖ if the element is clickable (inferred) | ✖ glass pane switches to `pointer-events: auto` when recording clicks | n/a | inspect mode: page gets **no** mouse events (`kHandledSuppressed`) |
| Third-party recording (rrweb, FullStory, Hotjar) | ✖ recorded and uploaded with the page (inferred from how DOM recorders work) | ✔ | ✔ | ✔ | ✖ | ✖ | ✔ |
| Framework owning `<html>` (React `hydrateRoot(document)`, Next.js app router) | ✖ risk: React 19 skips unexpected tags only in `<head>` and `<body>`; a whole-document re-render may remove the node (the script re-attaches up to 20 times – a fight with the page) | ✔ | ✔ | ✔ | ✖ | ✖ | ✔ |
| Accessibility tree | ~ empty generic `div`s, likely ignored by AT (inferred, not tested) | ✔ (native window not in the page's AX tree) | ✔ | ✔ | ~ | ~ | ✔ |
| Capture/screenshot of the page | ✖ in the picture unless concealed – Erfana removes it first (`conceal`) | ✔ never in `capturePage` | ✖ in the picture – hidden first | ✔ (embedder pixels, inferred) | – | – | – |
| Timing: rAF loop | ✖ a `requestAnimationFrame` tick every frame for as long as something is selected keeps the renderer producing frames (idle cadence, battery) | ~ main reads geometry via CDP | ~ | ~ | ✖ same rAF loop | ~ | ~ |
| Timing: forced style/layout | ✖ `getBoundingClientRect`, `getComputedStyle`, `scrollWidth` every frame | ~ `DOM.getNodeForLocation` / `getBoxModel` / `getContentQuads` force layout per read | ~ | ~ | ✖ | ~ | ~ |
| Page can **spoof** Erfana | ✖ page can move/hide the node; mitigated because main takes only checked numbers and decides itself (`pickPageMark.ts:21-27`) | ✔ geometry comes from CDP, not page script | ✔ | ✔ | – | – | – |

## 4. Primary-source findings

### 4.1 Chromium's `Overlay` domain – what DevTools uses
- Draws in a **separate non-ordinary page**: `overlay_page_ = Page::CreateNonOrdinary(...)` (`third_party/blink/renderer/core/inspector/inspector_overlay_agent.cc:1552`), painted into the inspected frame as a `FrameOverlay` foreign layer (`InspectorPageOverlayDelegate`, `:399-436`; `layer_->SetHitTestable(false)` at `:406`). Nothing enters the page's DOM, so T1–T2 hold.
- The layer is placed in the **root property tree state** (`:431-435`), i.e. fixed to the viewport, not attached to the scrolled content. It is repainted on the main thread (`ScheduleUpdate` → `ScheduleAnimation`, `:1439-1444`).
- **Chromium itself skips drawing the persistent overlay during page scroll**: `// Skip drawing persistent_tool_ on page scroll.` (`:1471-1478`, `is_page_scrolling_`). Inferred consequence: the engine overlay cannot follow a compositor-thread scroll frame-for-frame either – it is not a lag fix.
- `Overlay.enable` requires `DOM.enable` first (`:596-597`, "DOM should be enabled first").
- In **inspect mode** (`Overlay.setInspectMode`), the agent swallows input: `return WebInputEventResult::kHandledSuppressed` (`:1344-1367`) – the page then sees **no** mouse events, a T3 trace. Erfana does not use inspect mode (not in `src/main/services/browser/cdp/cdpAllowList.ts`; only `highlightQuad`/`hideHighlight`/`enable`/`disable`, lines 267-270).

### 4.2 Hit testing through CDP
- `DOM.getNodeForLocation` uses `HitTestRequest::kMove | kReadOnly | kAllowChildFrameContent` (`inspector_dom_agent.cc:1936-1938`). `kReadOnly` means the hit test does **not** update hover/active state – no T3 trace. It still needs up-to-date layout (forced lifecycle update – T4 timing trace; inferred from the `LayoutView::HitTest` path, not quoted).
- Other DOM agent reads force style/layout explicitly (`UpdateStyleAndLayout(DocumentUpdateReason::kInspector)`, e.g. `inspector_dom_agent.cc:1837`, `:2448`).
- **Edge-case behaviour change (inferred):** forcing a style flush between two page tasks that would otherwise have had no rendering opportunity in between can create a "style change event" that starts a CSS transition the page would not otherwise have run. The CSS Transitions spec leaves the timing of style change events to implementations ([css-transitions-1 § Starting of transitions](https://drafts.csswg.org/css-transitions-1/#starting)). Applies equally to U19's per-frame `getBoundingClientRect` and to CDP geometry reads; the rAF-loop version flushes every frame, CDP reads only when Erfana asks. Low practical risk; worth one line in the definition.

### 4.3 Is an attached debugger detectable?
- **`Runtime.enable` (Erfana enables it on every target for logs: `src/main/services/browser/cdp/cdpTargetLogs.ts:82`).** The classic `Error.stack`-getter + `console.debug` trick was broken by two V8 commits of 7 and 9 May 2025 ("Avoid error side effects in DevTools", "Apply getter guard throughout error preview") – [Castle, 2025-08-28](https://castle.io/blog/why-a-classic-cdp-bot-detection-signal-suddenly-stopped-working-and-nobody-noticed). A secondary write-up claims two bypasses still live "in every Chrome version as of April 2026": an inherited (non-own) `stack` getter, and a Proxy prototype whose `ownKeys` trap fires during console preview – both need only the Runtime domain enabled, not an open DevTools window ([dev.to, April 2026](https://dev.to/shuicici/v8s-official-devtools-fingerprint-patch-has-two-live-bypasses-heres-why-the-spec-is-to-blame-5gdn); not verified against V8 source). **So a page can very likely tell a CDP client with `Runtime` enabled is attached – today, in any mode, independent of Select mode.** Console calls also cost more while Runtime is on (argument serialisation) – a timing trace (inferred).
- **`Debugger.enable` (only during the freeze, `pickFreeze.ts:127-143`).** While the Debugger domain is on, a page's `debugger;` statement pauses; anti-debug scripts time it (`performance.now()` gap). The freeze already pauses the page, so this adds nothing new to Select mode's outline; keep `Debugger` **off** for any outline approach (inferred from V8 inspector behaviour, standard anti-debug practice; not tested here).
- **`DOM.enable` / `CSS.enable` / `Overlay.enable`** (Select mode on, `BrowserCdpSession.ts:288`): no page-visible API change found; they add per-mutation and per-style-sheet bookkeeping in the renderer (T4 only; inferred).
- `navigator.webdriver` is not set by attaching a debugger; it is set by `--enable-automation` or `Emulation.setAutomationOverride`, which Erfana does not send (allow list) – inferred from the CDP Emulation docs, not tested.
- Isolated world scripts (U19's runtime, `executeJavaScriptInIsolatedWorld`) are not reachable from the main world, but their **effects** on the shared DOM and their time are. Long Animation Frames attribute scripts only for the page's main world ([MDN, `PerformanceLongAnimationFrameTiming.scripts`](https://developer.mozilla.org/docs/Web/API/PerformanceLongAnimationFrameTiming/scripts)), so the isolated script's time shows up as unexplained frame duration rather than a named script (inferred).

### 4.4 What other tools inject
- **Playwright (inspector, codegen, `locator.highlight`)**: `document.createElement('x-pw-glass')`, `attachShadow({ mode: isUnderTest ? 'open' : 'closed' })`, `setAttribute('popover', 'manual')`, appended to `document.documentElement`; `pointerEvents = 'none'` by default and `'auto'` while recording clicks; positions refreshed each `requestAnimationFrame` by re-reading `getBoundingClientRect()`; a 500 ms timer re-installs it ([`packages/injected/src/highlight.ts`, main, fetched 2026-12-17](https://github.com/microsoft/playwright/blob/main/packages/injected/src/highlight.ts)). **U19 is structurally the same design.** Its node name is a well-known fingerprint; U19's anonymous `div` is less recognisable but has the same exposure.
- **Cypress runner**: `getOrCreateHelperDom` creates a `div`, `body.appendChild(container)`, `attachShadow({ mode: 'open' })`, highlight children `position: absolute`, `zIndex: '2147483647'` ([`packages/app/src/runner/dom.ts`:34-126, develop, fetched 2026-12-17](https://github.com/cypress-io/cypress/blob/develop/packages/app/src/runner/dom.ts)). Snapshot highlighting has also used a `data-cypress-el` attribute on the target (older fork of `snapshots.ts`; not re-checked on current code).
- **Chrome DevTools**: the `Overlay` domain (§ 4.1) – nothing in the DOM.
- **Firefox DevTools**: highlighter docs say appending markup to the content document "is not an option" and use the privileged `insertAnonymousContent` API, which renders content the page's DOM cannot see ([Firefox source docs – Highlighters](https://firefox-source-docs.mozilla.org/devtools/tools/highlighters.html)). This is the model of what a page-invisible in-renderer overlay looks like; Chromium has no web- or Electron-exposed equivalent (Chromium's `FrameOverlay` is internal C++). Inferred: getting it in Erfana means an Electron/Chromium patch.
- **Polypane**: I did not find primary sources on how its element highlighting is drawn; not assessed.

### 4.5 Frameworks owning `<html>`
React 19: "unexpected tags in the `<head>` and `<body>` will be skipped over" and a whole-document re-render keeps third-party **stylesheets** ([react.dev, 2024-12-05](https://react.dev/blog/2024/12/05/react-19)). U19 appends to `<html>`, outside both – inferred that a document-level re-render may drop or warn about it; the mark's re-attach loop (`pickPageMarkScript.ts:202-207`, `REATTACH_MAX = 20`) then actively re-inserts into a tree the framework is managing.

## 5. What the existing approaches expose (repo evidence)

### 5.1 U19 in-page mark – `src/main/services/browser/pick/pickPageMark.ts`, `pickPageMarkScript.ts`
- Deviation is stated in the code itself: "This deviates from 'the page sees no mutation' (ADR 0007 decision 6)" (`pickPageMark.ts:14-29`).
- Node: `document.createElement('div')` with `all: initial`, inline `!important` styles via `style.setProperty` (`pickPageMarkScript.ts:67, 275-284`), closed shadow root (`:286`), appended to `document.documentElement` (`:174-183`), `popover="manual"` + `showPopover()` when the target is in the top layer (`:178-180, 301-302`) – fires `beforetoggle`/`toggle` on the host (HTML popover spec; inferred that a capture listener on `window` sees them).
- Per-frame `requestAnimationFrame` loop (`:258-264`) calling `getBoundingClientRect`, `getComputedStyle` (`underFixed`, `measure`), `scrollWidth/Height` with the host briefly hidden (`:187-196`) – forced layout every frame, and the hide/show writes inline style each re-measure.
- Removes itself after 5 s without main pinging (`:259-262`) – good hygiene, but each `read`/`hover` is a script execution in the page process.
- Spoofing: the page can move/hide the node; main takes only checked geometry and decides itself (`pickPageMark.ts:21-27`). Correct mitigation, but it means the bubble position main tests presses against can be page-influenced.

### 5.2 Child-window band – `pickBandWindow.ts`, `pickBand.ts`, `pickSelected.ts`
- `BaseWindow` with no `webContents` – "no renderer process, no page and no script" (`pickBandWindow.ts:4-11`); `setIgnoreMouseEvents(true)` before first show and `focusable: false`, `showInactive()` (`:13-20, 79`). T1–T3 pass.
- Geometry comes from CDP (`DOM.getBoxModel` / `getContentQuads`) – T4 timing only; hover state not touched (`kReadOnly`, § 4.2).
- **Inferred risk to probe on Windows**: Chromium's native window-occlusion tracker on Windows can mark a window hidden when other windows cover it; if a large band window (e.g. a selected full-page element) were counted as opaque, the page could receive `visibilitychange` → `hidden` and throttled rAF. The band is sized to the clipped element box (`pickBand.ts:240`), so most of the time it covers little. Not tested; Erfana's menu layer is already off on Windows for other reasons (project CLAUDE.md, ADR 0011).

### 5.3 Engine fallback – `pickHighlight.ts:18-23, 115-118`
`Overlay.highlightQuad` (fill pinned to none) – nothing in the DOM; is in `capturePage` output, hidden first. Viewport-fixed quad: it does not follow scroll at all until re-sent.

### 5.4 Pre-existing page-observable behaviour changes in Select mode (not the outline's fault)
- `insertCSS('*, *::before, *::after { cursor: default !important }', { cssOrigin: 'user' })` – `pickModeSwitch.ts:24, 92`. Not in `document.styleSheets` (user origin; inferred), but `getComputedStyle(el).cursor` reads `default` – a T2 trace.
- `Emulation.setFocusEmulationEnabled` – `pickModeSwitch.ts:116`; `document.hasFocus()` and focus-dependent UI behave as focused – a deliberate T2/T3 change.
- Presses swallowed by `before-mouse-event` (`src/main/services/browser/input/browserMouseRouter.ts:14-35, 206-273`) – the page never sees the click (intended); moves still reach it, so hover effects run.
- Freeze: `Debugger.enable` + `Debugger.pause` (`pickFreeze.ts:8-12`).
- Session-wide, not Select-specific: `Runtime.enable`, `Log.enable`, optional `Network.enable` (`cdpTargetLogs.ts:81-84`) – the § 4.3 detection surface.

## 6. Risk notes for the next approaches (inferred unless stated)

| Approach | Detectability verdict | Watch out for |
|---|---|---|
| Native child window, faster geometry (e.g. compositor-driven, or CDP `Overlay`/`LayerTree` events) | Passes T1–T3 | Windows occlusion (§ 5.2); every extra CDP domain adds T4 traces – prefer reads that do not force layout |
| `<webview>` + embedder overlay element | Passes T1–T2 (embedder DOM is a different document and process) | Must be `pointer-events: none` and route the bubble press through main/`before-mouse-event`-equivalent, or the page sees `mouseout` (T3). Guest scroll and embedder paint come from different renderers → same lag class as the band unless synced (outside this candidate) |
| Chromium Surface Embed | Same as above | Same |
| Electron/Chromium patch: a page-invisible overlay layer tied to the element's scroll/transform nodes (a `FrameOverlay`-like layer, Firefox `insertAnonymousContent`-like) | Can pass T1–T3, and is the only route seen that can also scroll on the compositor without lag | Patch maintenance per Electron bump; must not be reachable from page script; still needs geometry reads (T4) |
| Any in-page node, even in a closed shadow root or top layer | Fails T1 | Playwright/Cypress-style fingerprint; session-replay leakage; framework fights |

## 7. Probe page

A hostile-page probe implementing the § 2 tests is at
`/Users/marcinobel/Projects/erfana/.local/select-outline-without-page-injection/raw/detectability-probe.html` (open it in an Erfana browser tab, toggle Select mode, select/hover/scroll, then read the on-page log). It records: mutations, `outerHTML` hash, child count of `<html>`, structural-selector matches, `scrollWidth/Height`, ResizeObserver, capture-phase events (pointer, focus, toggle, visibility), `document.hasFocus()`, a computed `cursor`, rAF/idle cadence, LoAF entries, and the two published `Runtime.enable` console probes. Not yet run – **unverified**.

## 8. Sources
- Repo: `src/main/services/browser/pick/pickPageMark.ts:3-36,142-189`; `pickPageMarkScript.ts:1-40,174-196,258-345`; `pickBandWindow.ts:1-30,55-80`; `pickBand.ts:240`; `pickHighlight.ts:3-34,115-118`; `pickModeSwitch.ts:24,92,116`; `pickFreeze.ts:3-26,127-143`; `pickBubble.ts:8-16`; `input/browserMouseRouter.ts:1-49,190-210`; `cdp/BrowserCdpSession.ts:286-301`; `cdp/cdpAllowList.ts:248-275`; `cdp/cdpTargetLogs.ts:81-84`; `docs/adrs/0007-pick-overlay-engine-drawn-through-cdp.md:27,68`; `specs/spec-t4-025-built-in-browser/requirements/02-requirements.md:80,654`.
- Chromium `third_party/blink/renderer/core/inspector/inspector_overlay_agent.cc` (main @ 6de9677b, 2026-12-16): lines 399-436, 596-597, 1340-1367, 1439-1478, 1552. `inspector_dom_agent.cc` lines 1837, 1922-1945, 2448.
- Playwright `packages/injected/src/highlight.ts` (main, fetched 2026-12-17): https://github.com/microsoft/playwright/blob/main/packages/injected/src/highlight.ts
- Cypress `packages/app/src/runner/dom.ts` (develop, fetched 2026-12-17): https://github.com/cypress-io/cypress/blob/develop/packages/app/src/runner/dom.ts
- Castle, "Why a classic CDP bot detection signal suddenly stopped working", 2025-08-28: https://castle.io/blog/why-a-classic-cdp-bot-detection-signal-suddenly-stopped-working-and-nobody-noticed (V8 commits 61a90754, e08e9734).
- dev.to, "V8's official DevTools fingerprint patch has two live bypasses", April 2026 (secondary): https://dev.to/shuicici/v8s-official-devtools-fingerprint-patch-has-two-live-bypasses-heres-why-the-spec-is-to-blame-5gdn
- Firefox DevTools highlighters: https://firefox-source-docs.mozilla.org/devtools/tools/highlighters.html
- React 19 release, 2024-12-05: https://react.dev/blog/2024/12/05/react-19
- MDN, LoAF `scripts`: https://developer.mozilla.org/docs/Web/API/PerformanceLongAnimationFrameTiming/scripts
- CSS Transitions Level 1, starting of transitions: https://drafts.csswg.org/css-transitions-1/#starting
