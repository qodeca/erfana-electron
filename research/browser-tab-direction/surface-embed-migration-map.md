# Browser tab on `<webview>` / Surface Embed – migration map

**Date:** 2026-12-17 · **For:** the owner of Erfana · **Branch read:** `feature/select-mode-uat` (Electron 44) · **Builds on:** [recommendation.md](recommendation.md), [surface-embed-macos-test.md](surface-embed-macos-test.md), [surface-embed-linux-test.md](surface-embed-linux-test.md), [surface-embed-fixes.md](surface-embed-fixes.md), [windows-test-handoff.md](windows-test-handoff.md), [ADR 0011](../../docs/adrs/0011-erfana-surfaces-over-the-page-and-main-process-key-routing.md)

## 1. In plain words

- **What this is.** A list of every part of today's browser tab, and what happens to each part if the page moves from a separate native layer into Erfana's own screen (the `<webview>` element, later running on Chromium's Surface Embed).
- **The good news.** About three quarters of the browser code does not care how the page is shown – profiles, permissions, downloads, sign-in, the agent capture, the debugging-protocol work. It stays as it is.
- **What goes.** The workarounds for "the page sits on top of everything": still pictures, the see-through outline and label windows, the bounds sync, most of the focus juggling. Roughly 3,000–4,000 lines can be deleted from the browser path.
- **The catch.** The HTML preview uses the same native-layer trick and shares the menu layer, the overlay guard and the view stack. Those stay until the preview moves too, so "15 workarounds down to 3" only happens fully after a second, smaller project.
- **Three new risks found here.** (1) The dock layout removes hidden tabs from the page, which would destroy a `<webview>` and lose the page – it must be kept mounted. (2) A link that opens in a new tab cannot be "adopted" into a `<webview>`; it would load fresh. (3) The main window must switch on `<webview>` support, so a strict gate is needed.
- **Size.** About 11–19 person-weeks for the browser tab on stock Electron 44 `<webview>`, with both engines side by side behind a switch; then 1–3 weeks to swap in Surface Embed when Electron ships it (Electron 48+, inferred mid-2027 or later).
- **Decisions for you** are in section 10.

## 2. Findings that change the plan

| # | Finding | Evidence | Effect |
|---|---|---|---|
| F1 | The HTML preview is also a `WebContentsView` and uses the same menu layer, overlay guard, view stack, find layer and drag freeze | `src/main/services/preview/PreviewSessionFactory.ts:497`; `src/renderer/src/components/Search/useSearchBarLayer.ts` header; `usePreviewSelectMode.ts:34-48`; `WindowViewStack.ts:17-19` | Those modules are **KEEP** until the preview moves. The browser only stops using them |
| F2 | Hidden editor tabs: the dock layout (`dockview` 4.9) renders panels "only when visible" by default (no `renderer:` option set anywhere in `src/renderer/src`) – inferred that a hidden tab's DOM is detached | `package.json:127`; `EditorAreaSplitPanel.tsx:105-109,244`; macOS test check 9: removing the element destroys the guest | Switching tabs or moving a tab to another split would **destroy the page**. Needs a keep-alive host (dockview `renderer: 'always'` or a portal) – NEW, high risk |
| F3 | Page-opened tabs adopt the `webContents` Chromium already created | `popups/TabWindowOpen.ts:16-27,196-200`; `BrowserTabService.ts:17-21` | A `<webview>` cannot wrap an existing `webContents` (inferred – no public Electron API). Such tabs must load the address fresh. Pop-up windows that keep `window.opener` can stay native windows |
| F4 | Today the main window does not allow `<webview>` (default `webviewTag: false`), and the menu layer explicitly refuses attaches | `src/main/index.ts:212-221`; `menuLayerSession.ts:156` | Main window needs `webviewTag: true` plus a `will-attach-webview` gate that only accepts attaches main armed. Spec 025-NFR-001 needs a new bullet |
| F5 | Creation is identity-gated: the view id is registered while its constructor runs | `browserSessionRegistry.ts:4-42,117-134`; `browserAppSetup.ts:234-245` | With `<webview>` the guest is created by Electron after the renderer adds the element. The registry needs an "attach slot" instead of a "constructor slot" – security-critical rewrite |
| F6 | Surface Embed: code cannot move keyboard focus from the page back to Erfana | macOS test check 8; Linux test finding 3; patch untested (`surface-embed-fixes.md` § 4.2) | Find bar, address bar (Ctrl/Cmd+L) and dialogs opened by a shortcut need a workaround (synthetic click or a brief hide – Linux test). Stock `<webview>` on 44.9.3 is fine |
| F7 | Phone/Tablet already scale through the debugging protocol, not CSS transform | ADR 0011 decision 6; `page/PageDeviceMode.ts`, `cdp/cdpDeviceEmulation.ts` | The Surface Embed CSS-transform defect does not hit Erfana, as long as no CSS transform is added on the `<webview>` |
| F8 | ~75 % of browser main-process code is engine-neutral | Section 4 tables | Most risk sits in about 12 files: creation, frame, focus, pick surfaces, stills |
| F9 | Key and mouse routing hang off the page's `before-input-event` / `before-mouse-event` | `input/BrowserTabInput.ts:217-218` | `before-input-event` on the guest is confirmed (macOS check 8). `before-mouse-event` on a guest is **not probed** (inferred to work) – Select mode depends on it |

## 3. Legend

- **KEEP** – unchanged. **ADAPT** – stays, with the named change. **DELETE** – a workaround for the native layer, no longer needed for the browser. **NEW** – must be built.
- **Effort:** S ≤ 2 days, M 3–7 days, L 8–15 days (one developer, estimates).
- **Risk:** Lo / Med / Hi – chance it costs more than the estimate or breaks a guarantee.
- Line counts are non-test source lines (`wc -l`), 2026-12-17. "(inf.)" marks an inferred claim.

## 4. Inventory and fate

### 4.1 Main process – creation, session, security (`src/main/services/browser/` root)

| Part | What it does | Files (lines) | Fate | Change | Effort | Risk |
|---|---|---|---|---|---|---|
| View creation | Builds the page `WebContentsView` with the frozen settings, registered while constructed | `browserAppSetup.ts:234-245` (500 total); `browserWebPreferences.ts` (85) | ADAPT | Webview engine: no construction in main; the frozen literal is written over the guest's settings in `will-attach-webview` (overwrite every key, delete `preload`, set `session`). `adoptedBrowserViewOptions` stays for pop-up windows | M | Hi |
| Session registry | Identity-based exemption from the app baseline; refuses unregistered browser-session `webContents` | `browserSessionRegistry.ts` (260) | ADAPT | New `expectGuest(session, tabId)` slot armed at tab create, consumed by the first `webview`-type `webContents` in that session; unarmed guests refused. DevTools and page-window slots unchanged | M | Hi |
| Main-window attach gate | – | `src/main/index.ts:212-221` | NEW | `webviewTag: true` only when the engine switch is on; `will-attach-webview`: refuse unless a slot is armed for this window, `src` must be `about:blank`, ignore `partition`/`preload`/`webpreferences` attributes (macOS check 6 shows hostile attributes are overridable) | M | Hi |
| Host-reload guest leak | – | – | NEW | Surface Embed defect 3: on main-window `did-frame-navigate` (main frame) close its guests (`surface-embed-fixes.md:183-190`). Harmless on stock | S | Lo |
| App baseline | Denies window open and navigation for every non-browser `webContents` | `src/main/utils/webContentsBaseline.ts` (77) | ADAPT | `classify` must return `exempt` for armed guests (type `webview`) | S | Med |
| Profiles per project | `session.fromPath(<sessionData>/browser-profiles/<name>/chromium)`, guards, lock, git and sync ignore, marker, deletes, generations | `BrowserProfileService.ts` (356), `browserProfile*.ts` (1,143), `profileGenerations.ts` (182), `browserSyncIgnore.ts` (60), `browserKeyringState.ts` (201) | KEEP | Session handed to the attach gate instead of the constructor. macOS check 6: cookie lands in the project profile | – | Lo |
| Session hardening | Request filter, local scheme refusal, session policy | `browserSessionPolicy.ts` (263), `browserAppRequestFilter.ts` (92), `browserLocalScheme.ts` (48) | KEEP | `hardenBrowserContents` called on the guest at attach | S | Lo |
| Navigation guard and policy | Page-started navigations checked under the `page` source | `tabNavigationGuard.ts` (65), `browserNavigationPolicy.ts` (147) | KEEP | Plus: the renderer never sets `src` after attach; main navigates (a `src` change is a browser-started load and skips `will-navigate` – inf.) | S | Med |
| Tab | Owns view, address, history, DevTools, local loads | `BrowserTab.ts` (500) | ADAPT | `view`, `viewFrame`, `applyBounds` (`BrowserTab.ts:68,315-318`) go behind a `BrowserSurface` interface; rest unchanged | M | Med |
| Tab service | Create, ownership by window, page-opened tabs, teardown | `BrowserTabService.ts` (420) | ADAPT | Create returns `{ tabId, engine }`; the tab binds when the guest attaches; `createFromPage` loads the address fresh on the webview engine (F3) | M | Med |
| Teardown | Ordered project teardown stages | `browserProjectTeardown.ts` (149) | ADAPT | Close the guest in main before the renderer drops the element | S | Med |
| Feature wiring | Per-tab feature list, event send, links, load state | `tabFeatureAttach.ts` (151), `tabFeatureRegistry.ts` (101), `tabEventSend.ts` (25), `browserTabLinks.ts` (41), `browserTabLoadState.ts` (70) | KEEP | – | – | Lo |

### 4.2 Main process – page placement, focus, device mode (`page/`, 4,066 lines)

| Part | What it does | Files (lines) | Fate | Change | Effort | Risk |
|---|---|---|---|---|---|---|
| View frame | Places, shows, hides, holds out the native view from renderer pushes; DIP conversion via the window zoom | `page/TabViewFrame.ts` (227) | DELETE (webview) | Replaced by a small "surface state": visible flag and page-area size reported by the renderer, for the fit and the hang-probe rate | M | Med |
| Placement maths | Full / device / width-only placement, pure | `page/widthPresetLayout.ts` (126) | ADAPT | Move to `src/shared/browser/` so the renderer sizes the `<webview>` itself; main keeps sending the scale | S | Lo |
| Page focus | Focus only when shown, only in the active window, waits for re-show | `page/TabPageFocus.ts` (235) | ADAPT | "Shown" comes from the element; focus into the page via the guest. NEW hand-back helper for Surface Embed (F6) | M | Hi |
| Focus logs | Diagnostics | `page/focusDropLog.ts` (69), `page/focusSourceLog.ts` (73) | KEEP | – | – | Lo |
| Device mode | One owner of metrics, identity, touch; pure reducer; bounded sends | `page/PageDeviceMode.ts` (500), `deviceModeState.ts` (476), `deviceModeSends.ts` (351), `pageDeviceModeTypes.ts` (98) | KEEP | Placement effect goes to the renderer, not `TabViewFrame.setMode`. CDP scale is the right path on both engines (macOS check 5 workaround a) | S | Med |
| Device screenshot | `Page.captureScreenshot` at device size; view held out of the window while it runs | `page/pageDeviceCapture.ts` (168) | ADAPT | "Hold out" has no webview equivalent: `display:none` stops drawing (check 9). Needs a probe of whether the spill happens inside a `<webview>` at all (inf.: the guest is clipped to its element) | M | Hi |
| Width-only fallback | `enableDeviceEmulation` | `page/pageFitEmulation.ts` (43) | KEEP | Probe on a guest | S | Med |
| Page features | Load errors, crash, find, zoom, history, hung notice, clear data | `page/BrowserTabPage.ts` (344), `BrowserPages.ts` (317), `historyStore.ts` (147), `hungNotice.ts` (82), `loadFailureLog.ts` (74), `browserClearData.ts` (144), `tabPageState.ts` (79), `tabFirstDocument.ts` (90), `tabDocumentAddress.ts` (32), `plainProfileFile.ts` (77), `terminalLocalAddressScan.ts` (96) | KEEP | Erfana pages hide the `<webview>` with `display:none` instead of detaching | S | Lo |
| Zoom per site | Signed `zoom.json`, applied per site | `page/zoomStore.ts` (115) | ADAPT | Probe: Electron makes a `<webview>` guest follow the host page's zoom (inf. from Electron's guest delegate); Erfana's own UI zoom could leak into pages | S | Med |

### 4.3 Main process – input (`input/`, 1,393 lines)

| Part | What it does | Files (lines) | Fate | Change | Effort | Risk |
|---|---|---|---|---|---|---|
| Tab input and routing state | Routes keys and mouse from page focus via the shared reducer | `input/BrowserTabInput.ts` (466), `tabInputFactory.ts` (72) | KEEP | Listeners stay on the guest `webContents` (`BrowserTabInput.ts:217-218`) | – | Lo |
| Key router | `before-input-event` page / erfana / drop | `input/browserKeyRouter.ts` (148) | KEEP | Confirmed on the guest (macOS check 8) | – | Lo |
| Mouse router | `before-mouse-event`: click guard, first-click rule, Select mode press blocking | `input/browserMouseRouter.ts` (368) | ADAPT | Probe `before-mouse-event` on a guest (F9). The click guard's "page moved" signal comes from the renderer's layout instead of `TabViewFrame` | M | Hi |
| Window keys while toolbar focused | `before-input-event` on Erfana's window | `input/appWindowBrowserKeys.ts` (138) | KEEP | The layer listener part stays for the preview | – | Lo |
| macOS app roles | `setIgnoreMenuShortcuts`, router performs Cmd+C/V/Q/H/M | `input/macAppRoles.ts` (88) | ADAPT | Probe on a guest; Linux test: a menu shortcut still fires while the page has focus | S | Med |

### 4.4 Main process – Select mode (`pick/`, 7,767 lines)

| Part | What it does | Files (lines) | Fate | Change | Effort | Risk |
|---|---|---|---|---|---|---|
| Outline band | Hover/selected outline as strips in a transparent, input-less child window over the page | `pick/pickBand.ts` (374), `pickBandWindow.ts` (129), `pickOutlineColours.ts` (75) | DELETE (window) / ADAPT (maths) | Strip geometry kept; strips drawn as a host-DOM overlay (`pointer-events:none`) over the `<webview>` – moves with the panel in the same frame; Wayland special case goes | M | Med |
| Select label window | Violet label over the page in a child window | `pick/pickLabelWindow.ts` (216), `selectLabels.ts` (120) | DELETE | Label is plain DOM over the `<webview>` | S | Lo |
| Bubble | "…" bubble on the band surface | `pick/pickBubble.ts` (95) | ADAPT | Drawn in the host overlay or kept in-page with the mark | S | Lo |
| Highlight | Band, or engine outline on Wayland | `pick/pickHighlight.ts` (206) | ADAPT | One path (host overlay); engine outline only as fallback | S | Lo |
| In-page selected mark | Sealed script in an isolated world draws the selected line in the page | `pick/pickPageMark.ts` (190), `pickPageMarkScript.ts` (365) | KEEP | Engine-neutral (CDP) | – | Lo |
| Pick wiring | Per-tab pipeline, band keep-off-menu logic | `pick/BrowserPicks.ts` (423), `pickAppSetup.ts` (239), `browserTabPickDeps.ts` (114) | ADAPT | Drop band/label window plumbing and `canPlaceBandWindow` (`pickAppSetup.ts:34,75`) | M | Med |
| Hit test, frames, geometry, walk, selection, hover, freeze, capture reads | All through the tab's CDP session | `BrowserTabPick.ts` (497), `pickHover.ts` (332), `pickHitTest.ts` (193), `pickFrames.ts` (292), `pickGeometry.ts` (239), `pageGeometry.ts` (182), `pickWalk.ts` (141), `pickSelection.ts` (235), `pickSelected.ts` (499), `pickFreeze.ts` (147), `pickFreezeGate.ts` (79), `pickCdp.ts` (281), `pickEmbedHost.ts` (113), `pickElement.ts` (223), `pickCaptureReads.ts` (236), `pickCaptureTake.ts` (169), `pickPainted.ts` (56), `pickStartTarget.ts` (195), `pickSupport.ts` (132), `pickModeSwitch.ts` (118), others (~380) | KEEP | `pageGeometry`'s view-to-window origin comes from the renderer's element rect. Debugger attached to guests passed 106 close cycles (macOS check 7) | S | Med |

### 4.5 Main process – capture, CDP, site features

| Part | What it does | Files (lines) | Fate | Change | Effort | Risk |
|---|---|---|---|---|---|---|
| Surface still | `capturePage` picture under menus and suggestions | `capture/surfaceStill.ts` (49) | DELETE | Menus draw over the live page | S | Lo |
| Capture, store, render, hints, source maps | The agent capture | `capture/*` other 11 files (1,941) | KEEP | Probe guest `capturePage` on Surface Embed (inf. works; only host captures were tested) | S | Med |
| CDP session, allow-list, pinned functions, isolated worlds, logs, hang probe, flood budget | The only debugger caller; allow-listed commands | `cdp/*` (3,036) | KEEP | Attaches to the guest `webContents` | – | Lo |
| Comments | Add comment on the picked element | `comments/*` (368) | KEEP | – | – | Lo |
| Right-click menu model | `context-menu` event → item model | `contextMenu/*` (253) | KEEP | Drawn by the DOM menu over the live page | – | Lo |
| Page dialogs, leave page, strip rows | Native `alert`/`confirm`, `will-prevent-unload`, guarded rows | `dialogs/*` (458) | KEEP | Probe: native box parented to the host window (inf.) | S | Lo |
| Downloads | Ask first, quarantine, names | `downloads/*` (455) | KEEP | Session-level | – | Lo |
| Local files | Per-folder loopback servers, confinement | `local/*` (913) | KEEP | – | – | Lo |
| Permissions, strip | Site permission prompts in the strip | `permissions/*` (1,139) | KEEP | Keyed by guest `webContents` | – | Lo |
| Site: certificates, auth, user agent, keyring, private network, clipboard marks | | `site/*` (2,015) | KEEP | `pageClipboardMarks` relies on `isRegisteredView` – guests must count | S | Lo |
| Pop-up windows | Own `browserPopup` window kind with a native page view | `popups/BrowserPopupWindow.ts` (279), `popupWindowElectron.ts` (112), `BrowserPopups.ts` (191), `popupActivation.ts` (147), `popupBlockedRow.ts` (89), `popupExceptionStore.ts` (100), `windowFeatures.ts` (114) | KEEP | Pop-ups keep `window.opener` and stay native windows (nothing is drawn over them) | – | Lo |
| Window-open policy | Tab vs pop-up decision, adopts Chromium's `webContents` for tabs | `popups/TabWindowOpen.ts` (228) | ADAPT | Webview engine: a no-opener open is denied and re-issued as a new tab loading the URL (loses a form POST into a new tab – inf.); `allowpopups` handling on the guest needs a probe | M | Med |

### 4.6 Main process – shared native-view machinery

| Part | What it does | Files (lines) | Fate | Change | Effort | Risk |
|---|---|---|---|---|---|---|
| Window view stack | Keeps menu layers above page views | `windowViews/WindowViewStack.ts` (146) | KEEP | Browser tabs stop being page-kind views; preview keeps using it (F1) | S | Lo |
| Menu layer | Transparent views for menus, toasts, find bar, label | `menuLayer/*` (1,308): `MenuLayerHost.ts` (480), `FindLayer.ts` (220), `layerView.ts` (218), `menuLayerSession.ts` (157), `menuLayerWindows.ts` (132), others | KEEP / DELETE part | KEEP for the HTML preview. DELETE the label mode (`MenuLayerHost.ts:105`, `menuLayerWindows.ts:49`) – browser-only. Retire the rest only if the preview moves | S | Lo |
| Test hooks | Main-side e2e harness | `testHooks/browserHook.ts` (265), `browserInputHook.ts` (148), `browserPageHook.ts` (79), `browserPickHook.ts` (241), `browserDeviceHook.ts` (98), `browserPopupHook.ts` (105), `browserSiteHook.ts` (77), `browserProbeHook.ts` (458), `browserProbeSiteHook.ts` (154), `menuLayerHook.ts` (168) | ADAPT | Resolve tabs to the guest `webContents`; `toViewPoint` and `placement()` read the element rect; `browserProbeHook` rewritten for webview probes. `sendInputEvent` must target the guest (host input never reaches it – macOS check 3) | M | Med |

### 4.7 IPC (`src/main/ipc/`, `src/shared/ipc/`)

| Part | What it does | Files (lines) | Fate | Change | Effort | Risk |
|---|---|---|---|---|---|---|
| `browser-tab:create` | New tab | `browser-tab-handlers.ts` (278), `browser-tab-schema.ts` (483) | ADAPT | Response gains `engine`; arms the attach slot | S | Med |
| `browser-tab:bounds` / `boundsApplied` | Seq/ack bounds sync with the native view | `browser-tab-channels.ts:31,86`, `browser-tab-page-schema.ts` (76) | ADAPT | Slimmed to "visible + page-area size" (for fit and hang-probe rate); no ack | S | Lo |
| `browser-tab:still` | Picture for surfaces over the page | `browser-tab-channels.ts:47` | DELETE | – | S | Lo |
| `browser-tab:selectLabel` | Label to the child window | `browser-tab-channels.ts:49`, `ipc/browserTab/label-handlers.ts` (41) | DELETE | Label is renderer DOM | S | Lo |
| `browser-tab:focusPage`, `focusOrigin`, `toolbarFocus`, `focus` event | Focus routing | channels file | KEEP / ADAPT | `focusPage` may also be done in the renderer (`webview.focus()`); main still told for the first-click rule | S | Med |
| NEW `browser-tab:fit` event | – | – | NEW | Main → renderer: device scale and size for the `<webview>` element (today main places the view itself) | S | Lo |
| Every other `browser-tab:*` channel (navigate, history, find, zoom, widthPreset, devTools, pick, capture, comment, strip, downloads, certificate, clearData, forget, suggest, pageClipboard, popup channels) | | `browserTab/*-handlers.ts` (628), schemas (~900) | KEEP | Sender gates unchanged | – | Lo |
| `menu-layer:*` | Layer open/update/close/toasts/find/status | `menu-layer-handlers.ts` (121), `menu-layer-channels.ts` (44), `menu-layer-schema.ts` (251) | KEEP | Browser stops routing to it; drop the label model kind | S | Lo |
| Sender gate | `isTrustedSender` by `webContents` identity and window kind | `senderValidation.ts` (152), `appWebContents.ts`, `registry.ts` (214) | KEEP | Guests are never registered app contents; add a test that a guest is refused | S | Lo |

### 4.8 Preload (`src/preload/`)

| Part | Files (lines) | Fate | Change | Effort | Risk |
|---|---|---|---|---|---|
| Browser tab bridge | `browserTabBridge.ts` (62), `browserBridge.ts` (14), `apiContract.types.ts` (103) | ADAPT | Remove `bounds` ack, `still`, `selectLabel`; add `fit` | S | Lo |
| Pop-up host preload | `browserPopup.ts` (42) | KEEP | – | – | Lo |
| Menu layer preload and bridge | `menuLayer.ts` (52), `menuLayerBridge.ts` (27) | KEEP | Preview uses it | – | Lo |
| Page preload | none (025-NFR-001) | KEEP | The attach gate must delete any `preload` attribute (macOS check 6) | – | Med |

### 4.9 Renderer

| Part | What it does | Files (lines) | Fate | Change | Effort | Risk |
|---|---|---|---|---|---|---|
| Page area | Frame around the placeholder the native view covers | `BrowserPanel/PageArea.tsx` (165), `BrowserPanel.css` (477) | ADAPT | Renders the `<webview>` element (engine switch), sized by CSS; Erfana pages hide it with `display:none` | M | Med |
| Keep-alive host | – | – | NEW | Keep the `<webview>` attached across tab switches and split moves (F2): dockview `renderer: 'always'` for browser panels, or a portal host – probe first | M–L | Hi |
| Bounds hook and owner | Measures the placeholder, merges "where" and "whether" | `useBrowserBounds.ts` (165), `services/browser/browserViewBounds.ts` (202) | DELETE / ADAPT | Shrinks to reporting visibility and area size | M | Lo |
| Still image path | Picture under menus, occluders, overlays | `StillImage.tsx` (114), `useStillSurface.ts` (89), `services/browser/browserStill.ts` (273), `browserOcclusionStill.ts` (141) | DELETE | Menus, dropdowns, suggestions, dialogs draw over the live page | M | Lo |
| Select label row | DOM row above the page (Wayland fallback) | `SelectLabelRow.tsx` (141), `.css` (52) | ADAPT | Becomes the only label, over the page | S | Lo |
| Pick outline overlay | – | – | NEW | DOM overlay over the `<webview>` drawing main's strips | S–M | Med |
| Find row | Find bar, mirrored to the find layer | `FindRow.tsx` (192), `Search/useFindLayer.ts` (187) | ADAPT | Browser: plain DOM over the page's corner. `useFindLayer` stays for the preview's `SearchBar` | S | Lo |
| Menus over the page | Layer vs DOM menu host | `PageContextMenu.tsx` (91), `useRowDropdown.ts` (133), `AddressSuggestions.tsx` (135), `ContextMenu/LayerMenuHost.tsx` (165), `Toast/useToastLayer.ts` (161) | ADAPT | Browser tab no longer counts as a native view for placement, so the DOM host is chosen | S | Lo |
| Overlay guard and drag freeze | Hides native views under overlays and during drags | `services/preview/OverlayGuardService.ts` (458), `nativeViewKinds.ts` (156), `nativeViewOcclusion.ts` (137), `previewDragFreeze.ts` (388), `hooks/useSplitterDragFreeze.ts` (182), `nativeViews/nativeViewGeometry.ts` (149), `stores/useOverlayOccluderStore.ts` (312) | ADAPT | Remove the browser kind (`nativeViewKinds.ts:126-140`); preview kind stays | M | Med |
| Keys, focus | Forwarded keys, F6 cycle, toolbar focus | `useBrowserKeys.ts` (295), `useBrowserPageFocus.ts` (147), `useClosingPress.ts` (66), `useRovingToolbar.ts` (129) | ADAPT | Focus into the page via the element; hand-back workaround (F6) | M | Hi |
| Select mode UI | Toggle, menu, dialog, announcer, context picture | `useBrowserPick.ts` (492), `PickSurface.tsx` (242), `SelectMenu.tsx` (160), `PickAnnouncer.tsx` (94), `contextPicture.ts` (146), `PickRow.tsx` (256), `pickRow.logic.ts` (266) | KEEP | Menu uses the DOM host | S | Lo |
| Toolbar, address bar, strip rows, Erfana pages, dialogs, zoom, width menu | | `AddressBar.tsx` (250), `NavigationRow.tsx` (123), `StripRow(s).tsx` (374), `ErrorPages.tsx` (206), `ErfanaPages.tsx` (104), `SignInBox.tsx` (144), `ClearData*.tsx` (224), `ForgetDataDialog.tsx` (82), `ZoomControl.tsx` (87), `WidthPreset*.tsx` (175), logic files (~1,000) | KEEP | – | – | Lo |
| Tab lifecycle, events | Panel ↔ main tab | `services/browser/browserTabLifecycle.ts` (182), `browserTabEvents.ts` (135) | ADAPT | Mount the element after create; adopted tabs mount a fresh element | S | Med |
| Menu layer app | Layer page bundle | `renderer/src/menuLayer/*` (~520) | KEEP / DELETE part | `LabelSurface.tsx` (38) deleted | S | Lo |

### 4.10 Docs, specs, ADRs

| Document | Fate | Change |
|---|---|---|
| Spec 025 `02-requirements.md` (843) | ADAPT | 025-FR-054 (still image under menus and dialogs), 025-FR-007 (hidden tabs), 025-FR-012 (placement), 025-FR-026 (outline outside the page), 025-NFR-001 (new bullet: main window `webviewTag` behind the attach gate). Acceptance 025-AC-073 and the still-image ACs |
| Spec 025 `001-solution-design.md` (687) | ADAPT | § 3.1, § 4, § 7, § 9 (bounds), § 12 harness |
| Spec 024 (unified comments) | KEEP | Browser comments are engine-neutral |
| ADR 0011 (185) | SUPERSEDE in part | Decisions 1–3, 5, 6 placement, 10, 16 and the 2026-12-14 amendment; keep 11–15 (key routing) |
| ADR 0007 decision 6, ADR 0008, ADR 0009 decision 5 | ADAPT | Band surface; freeze unchanged; registry identity via attach slot |
| NEW ADR | NEW | "Page surface is `<webview>`, engine swappable" and "no fork, no second engine" (recommendation decision 5) |
| `docs/security.md` (1,061) | ADAPT | § Browser permissions and navigation (567), § Menu layer (592) – find-layer row retires for the browser; new rows: attach gate, guest leak |
| `docs/ipc-patterns.md` (686) | ADAPT | § Built-in browser (498), § Menu layer (563) |
| `docs/designs/browser/README.md` (1,420), Layering card | ADAPT | Anatomy zones, still-image rules |
| CLAUDE.md "Menu layer" IPC invariant | ADAPT | Browser no longer a page-kind view |

## 5. Security invariants that must survive

| Invariant | Today | On `<webview>` | Test that proves it |
|---|---|---|---|
| Page reaches no Erfana bridge or IPC | No preload; IPC gated by `webContents` identity (`senderValidation.ts`, `appWebContents.ts:59-69`) | Same; guest never registered; attach gate deletes any `preload`/`nodeintegration` attribute | `browser-tab-isolation.e2e.ts` + NEW hostile attach test (renderer adds a `<webview>` with `preload`, `partition`, `webpreferences`) |
| Frozen page settings | One literal, unit-tested (`browserWebPreferences.ts:22-42`) | Same literal written over `webPreferences` in `will-attach-webview` (overwrite, not merge) | Unit test on the gate's output vs the literal |
| Identity-based baseline exemption | Constructor slot (`browserSessionRegistry.ts:117-134`) | Attach slot per tab, per window; unarmed guest refused and logged | Unit tests + e2e: an unarmed `<webview>` never loads |
| Per-project profile, under `sessionData` | `session.fromPath` at view build (`BrowserProfileService.ts:319`) | Same session set in the gate; `partition` attribute ignored | macOS check 6 already shows it; port to e2e (`browser-tab-persistence`) |
| Browser session separate from app and preview | Separate sessions | Unchanged | 025-NFR-001 suite |
| Main window sandboxed, context isolation | `index.ts:212-221` | Unchanged (macOS check 6: stays sandboxed); `webviewTag: true` added only with the switch | Unit test on window prefs |
| Main-window CSP | `default-src 'self'` (`src/renderer/index.html:8`) | Must not add `object-src 'none'` – it blocks Surface Embed (macOS check 10) | Lint or unit check on the CSP string |
| Navigation guards | `tabNavigationGuard.ts`, `browserNavigationPolicy.ts` on the page | Same on the guest; `src` only `about:blank` at attach; renderer never sets `src` again | `browser-hostile-pages`, `browser-origin-spoofing` |
| Window-open policy and pop-up kind | `TabWindowOpen.ts`; pop-up host kind allow-list (ADR 0011 decision 9) | Pop-ups unchanged; tabs re-created, never adopted | `browser-popups-dialogs` |
| CDP allow-list, one caller | `cdp/cdpAllowList.ts`, `BrowserCdpSession.ts` | Unchanged | Existing unit tests |
| Untrusted fences | Capture written by main, `@path` pasted, prompt templates fence page text, `terminal:sendPrompt` guard | Unchanged | `browser-send-guard`, `browser-hostile-terminal` |
| Consent prompts outside the page area | Strip rows above the page (025-FR-054) | Same rule; host DOM can now draw over the page, so a review rule must keep permission and sign-in prompts in the strip | Visual and e2e checks |
| Clickjacking guard | 500 ms pointer guard after row shifts and layer shows | Row-shift guard kept; layer guard N/A for browser menus (DOM menus) | `browser-keys`, `browser-device-keys-pick` |
| Page clipboard marks | `isRegisteredView` (`browserAppSetup.ts:277-281`) | Guests counted as registered views | Unit test |
| Teardown order | ADR 0009 decision 14 stages | Plus: main closes the guest before the element goes; host-reload leak closed | NEW e2e: reload main window, count guests |

## 6. E2E specs that would break and why

55 browser-related specs, about 19,400 lines; page objects about 4,700 lines. Most specs drive the page through main-side hooks on the tab's `webContents`, so they survive if the hooks resolve to the guest (inf.).

| Spec (lines) | Why it breaks | Fate |
|---|---|---|
| `browser-engine-probes.e2e.ts` (815) | Probes native-view behaviour (off-screen `setBounds`, detach, still-drop delay) | Replace with webview probes |
| `menu-layer.e2e.ts` (363) | Browser half asserts menus in the layer over the page | Split: preview half KEEP, browser half rewritten as DOM-over-live-page |
| `browser-tree-menu.e2e.ts` (234) | Asserts the still picture behind a menu | Rewrite (page stays live) |
| `browser-tab-ui.e2e.ts` (269) | "Native-view guard with settings and a toast over a browser tab" | Adapt |
| `browser-device-screen.e2e.ts` (395) | Real-screen pixels, hold-out during capture, band | Rewrite around the element |
| `browser-device-fit.e2e.ts` (179), `browser-device-select.e2e.ts` (174), `browser-device-geometry.e2e.ts` (280), `browser-device-touch-pick.e2e.ts` (437) | Read view placement and bounds | Adapt to element rect |
| `browser-pick-mode.e2e.ts` (705), `browser-pick-menu.e2e.ts` (789), `browser-pick-ui.e2e.ts` (212), `browser-capture-content.e2e.ts` (782) | Band window, label window, still image under the menu | Adapt (band → DOM overlay; still gone) |
| `browser-send-keys.e2e.ts` (697), `browser-select-send.e2e.ts` (300), `browser-pick-freeze.e2e.ts` (452) | Still-image states and focus return to the page | Adapt; focus hand-back on Surface Embed |
| `browser-keys.e2e.ts` (658) | Focus moves between page and Erfana | Adapt; likely fails on Surface Embed until F6 is worked around |
| `browser-page-features.e2e.ts` (584) | Width presets "in their clipping parent", screen reads | Adapt |
| `browser-tab-navigation.e2e.ts` (283) | Hidden tabs detach the view | Adapt (keep-alive host) |
| `browser-popups-dialogs.e2e.ts` (423) | Page-opened tab adopts Chromium's `webContents` | Adapt (fresh load) |
| `visual-regression.browser.e2e.ts` (311) | Baselines include the still image | New baselines |
| `browser-pick-highlight.bench.ts` (304), `browser-pick-send.bench.ts` (332) | Measure the band path | Re-baseline |
| All other browser specs (about 30: capture, certificates, device identity/parity/reliability/rotate/devtools, downloads, hostile pages and terminal, local files, logging, media, origin spoofing, pick frames/pointer/freeze-pause, profile safety, send, send guard, tab chrome, isolation, persistence, toolbar, `select-mode-browser`, `html-preview-open-in-browser`) | Engine-neutral checks through main | Expected to pass (inf.) |
| NEW | Attach gate hostile test; host-reload guest leak; tab switch and split move keep the page; menu over live page on Windows; focus hand-back | Write |

## 7. Running both engines side by side

- **One switch, read at window creation:** `ERFANA_BROWSER_ENGINE=view|webview` plus a hidden setting, the same pattern as `ERFANA_MENU_LAYER` (`menuLayerSupport.ts`). The main window gets `webviewTag: true` only when it is `webview`. A change needs a restart.
- **One seam in main – `BrowserSurface`:** `create(session)`, `contents`, `setVisible`, `place(area)`, `focus()`, `stillCapture()`, `onShownChanged`. Two back ends: `NativeViewSurface` (today's `TabViewFrame` + `WindowViewStack` + band/label windows) and `WebviewSurface` (attach slot + renderer-reported state). `BrowserTab` holds a surface instead of `view` and `viewFrame`.
- **One seam in the renderer:** `PageArea` renders the placeholder or the `<webview>` from the `engine` field in the create response; the still path and the native-view guard run only for `view`.
- **Pop-ups** stay native windows on both engines.
- **CI:** run the full browser e2e set on the default engine and a smoke subset (about 15 specs) on the other, on the Linux lane; flip roles when the default changes.
- **Fixed end:** remove the native path one to two releases after `webview` becomes the default (recommendation § 6).

## 8. Phases and exit criteria

| Phase | Work | Exit criteria | Effort (estimate) |
|---|---|---|---|
| A – Seam | `BrowserSurface` in main, `PageArea` switch, native back end only | Zero behaviour change: unit, e2e and benches green; no file outside the seam touches `WebContentsView` for browser tabs | 1.5–3 weeks (can overlap Phase 1 of the recommendation) |
| B – Gate and spike | Attach gate, registry slot, main-window switch, keep-alive probe, `before-mouse-event` / `capturePage` / zoom / dialog / fullscreen probes on stock 44 | Hostile attach tests pass; per-project profile in e2e; probes recorded; recommendation's Phase 2 pass/fail list measured | 1.5–2.5 weeks |
| C – Parity on `webview` | Device mode, focus and keys, Select overlay, menus/find/suggestions as DOM, page-opened tabs, hidden tabs | All browser e2e pass on `webview` (rewritten specs included); both engines green in CI; macOS + Linux | 4–7 weeks |
| D – Default and soak | `webview` default; Windows verified (menus over a live page for the first time there) | One release with no high-severity browser bug; UAT signed; benches within +20 % CPU | 1–2 weeks of work, one release of soak |
| E – Delete native path | Remove `TabViewFrame`, stills, band/label windows, browser guard kind, label layer mode; docs, spec 025, ADRs | No `view` engine code left for tabs; `docs/security.md`, `ipc-patterns.md`, ADR 0011 updated | 1.5–2.5 weeks |
| F – Surface Embed swap | Electron upgrade when #54314 ships; re-run the 12 checks on three OSes; keep the leak and focus workarounds until fixed upstream | 12-check suite passes or each failure has a shipped workaround | 1–3 weeks, Electron 48+ (inf. mid-2027 or later) |
| Optional G – HTML preview | Same move for the preview | Menu layer, find layer, overlay guard, view stack and drag freeze can be retired | 3–6 weeks (inf., not mapped here) |

## 9. Total effort

| Package | Low (days) | High (days) |
|---|---|---|
| Seam (main + renderer) | 6 | 10 |
| Attach gate, registry, main-window switch, leak workaround | 6 | 10 |
| Renderer `<webview>` host and keep-alive | 5 | 10 |
| Device mode and device screenshot | 4 | 8 |
| Focus, keys, mouse router | 5 | 10 |
| Select overlay (band and label to DOM) | 4 | 7 |
| Menus, find, suggestions, still removal, guard kind removal | 4 | 6 |
| Page-opened tabs and pop-up policy | 2 | 4 |
| Zoom, dialogs, fullscreen, downloads, permissions probes | 2 | 4 |
| E2E: hooks, rewrites, new hostile and engine tests, CI matrix | 10 | 15 |
| Docs, spec 025, ADRs | 3 | 5 |
| Delete native path | 4 | 7 |
| **Browser tab on stock `<webview>`** | **55 (≈ 11 weeks)** | **96 (≈ 19 weeks)** |
| Later: Surface Embed swap | 5 | 15 |
| Optional: HTML preview | 15 | 30 (inf.) |

This is higher than the recommendation's 4–6 + 1–2 weeks for Phase 3a because it counts the e2e rewrite, the security gate, docs and the keep-alive problem (F2), which were not visible there.

## 10. Decisions for you

1. **Move the HTML preview too, later?** Without it the menu layer, overlay guard and view stack stay (F1). Recommended: yes, as a follow-up after the browser lands.
2. **Links that open a new tab load fresh** (no adoption). A form posted into a new tab would arrive as a plain load (inf., rare). Recommended: accept.
3. **Hover outline drawn in Erfana's DOM over the page** (not inside the page). Changes ADR 0007 decision 6 wording only. Recommended: yes.
4. **Ship on stock Electron 44 `<webview>`, or wait for Surface Embed?** Stock showed a one-step resize lag on macOS (17 of 39 frames) but none on Linux. Recommended: build on stock behind the switch; decide the default after Phase B measures it.
5. **Allow `<webview>` in the main window behind a strict attach gate** (spec 025-NFR-001 change). Recommended: yes, after the Phase B hostile tests pass.

## 11. Method and limits

- Read the five direction notes and ADR 0011; listed every non-test file under `src/main/services/browser/`, `menuLayer/`, `windowViews/`, `src/preload/`, `src/shared/ipc/`, `src/renderer/src/components/Panels/BrowserPanel/`, `Search/`, `ContextMenu/`, the e2e specs and page objects; read each file's header and the engine-touching lines cited above. Function bodies were not reviewed line by line.
- Not run: no code, no probe, no test. Every behaviour of stock `<webview>` on Electron 44 that the macOS and Linux tests did not cover is marked inferred.
- Windows: no Surface Embed result yet (`windows-test-handoff.md`).
