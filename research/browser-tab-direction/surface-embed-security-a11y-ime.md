# Surface Embed `<webview>` – security, accessibility, typing and platform review

**Date:** 2026-12-17 · **For:** the owner of Erfana · **Scope:** what moving the browser tab from today's separate native view (`WebContentsView`) to `<webview>` on Chromium "Surface Embed" (Electron draft PR electron/electron#54314) changes for security, screen readers, keyboard and Asian-language typing (IME, input method editor), and Windows/Linux. Read from source; nothing was built or run for this report.
**Builds on:** [recommendation.md](recommendation.md), [surface-embed-macos-test.md](surface-embed-macos-test.md), [surface-embed-linux-test.md](surface-embed-linux-test.md), [surface-embed-fixes.md](surface-embed-fixes.md), `docs/security.md`, ADR 0011, the probe app in `.local/downloads/electron-surface-embed-pr54314/probe-app/`.

## Summary in plain words

- **The web page stays as isolated as today.** It still runs in its own locked-down process, in the project's own profile, and it has no way to talk to Erfana's screen (the old `contentWindow`/`postMessage` link is gone).
- **The new risk is the other way round.** Once Erfana's own screen holds the page as an element, code in Erfana's screen can run scripts in, download from, or capture any signed-in site – past Erfana's existing IPC checks. A bug or injected script in Erfana's screen would therefore matter more. There is a fix to try: main-process code that blocks those page controls (untested).
- **Typing can go to the wrong place.** On the unfixed build, when Erfana moves focus to its own field (find bar, prompt dialog), typed text still goes to the web page. That is a privacy risk, not just a bug. A patch is written but not compiled; a workaround exists.
- **Screen readers should work on all three systems.** The page's content is attached into Erfana's own accessibility tree. That has been seen on Linux, but no real screen reader (VoiceOver, NVDA, JAWS, Orca) has been tried yet, and Windows may announce the page area as "unavailable".
- **Windows and Linux:** I found no Windows- or Linux-only defect in the code. Windows is simply untested, and Wayland is barely tested upstream.
- **What it means for you:** nothing here stops the plan. Section 5 lists 44 tests that must pass before shipping; the five marked **(stop)** are the recommendation's stop rules.

Words used: **host** = Erfana's own window page; **guest** = the web page inside the `<webview>`; **main** = Erfana's main (Node) process; **SE** = Surface Embed. "Inferred" marks a claim read from code but not run.

## 1. Security

Sources: Electron PR #54314 head `d2ebbd30` in `/Users/marcinobel/Projects/erfana-electron-build/electron-src/src/electron` (paths below starting `lib/`, `shell/`, `docs/` are there), Chromium 155.0.8046.0 in the same `src/` tree. Note: the Chromium tree there already has Erfana's two fixes applied as commits (306a7a0e29 transform size, aa9ec29b83 focus hand-back), and the Electron checkout carries them as uncommitted patch files. So `components/surface_embed/browser/surface_embed_host.cc:218-236` shows the **patched** blur handling; the unpatched build (`git show 6ccffd7a50`) has a `TODO(crbug.com/508638062)` no-op there (`surface-embed-fixes.md` § 4.2). Neither fix has been compiled or run.

### 1.1 What changes in the main window when `webviewTag: true`

| Item | What the source says | What Erfana must do |
|---|---|---|
| Who may create a guest | Only a `webContents` whose last web preferences have `webviewTag` – checked per internal IPC (`lib/browser/guest-view-manager.ts:254-280`). The Surface Embed host interface is bound only for frames of such a `webContents` (`shell/browser/electron_browser_client.cc`, PR hunk at ~1740: `if (!prefs \|\| !prefs->IsWebviewTagEnabled()) return;`). The check is **per `webContents`, not per frame or origin**. | Turn it on for the `main`-kind window only. Popups, overlays, menu layer, preview, rasterize and PDF sessions keep `webviewTag: false` (they do today) and keep `will-attach-webview` → `preventDefault()` (as `src/main/services/menuLayer/menuLayerSession.ts:156` already does). |
| Checklist 12 – verify options before creation (`docs/tutorial/security.md:547`) | `will-attach-webview` fires before the guest exists (`guest-view-manager.ts:105`), with the parsed preferences. The page-side attributes can set `preload`, `nodeintegration`, `partition`, `plugins`, `disablewebsecurity`, `blinkfeatures`, `allowpopups`, `useragent`, `httpreferrer` and a free-form `webpreferences` string that is spread over everything (`guest-view-manager.ts:32-74`). Only six keys are forcibly inherited from the embedder, and only when the embedder has the safe value (`:55-71`). | In the gate, **delete every key** of `webPreferences` and assign Erfana's frozen `BROWSER_WEB_PREFERENCES` (`src/main/services/browser/browserWebPreferences.ts:21-41`) plus `session` – do not patch key by key as the probe did (the probe left `plugins`, `enableBlinkFeatures`, `disablePopups`, `zoomFactor` untouched – `probe-app/main.js:100-111`). Delete `params.useragent`, `params.httpreferrer`, `params.partition`. Probe check 6 (macOS and Linux) showed a hostile `<webview>` still got the project session, no preload and `sandbox: true`. |
| Disable Node, strip preload | The guest is a normal `WebContents` created from those preferences (`guest-view-manager.ts:110-114`; `shell/browser/api/electron_api_web_contents.cc:1811-1830`). With no `preload`, the guest has no `ipcRenderer` and cannot use `sendToHost` (the only guest→embedder IPC, `guest-view-manager.ts:169-175`). | As above. Keep the 025-NFR-001 rule "the page runs no Erfana code". |
| Partition / session pinning | `webPreferences.session` set in the gate wins; probe check 6 confirmed cookies land in the project profile, 0 in default. Profile folder must be under `sessionData` (probe note). | Pick the session from main-side tab state, never from a renderer attribute. If a per-tab token is needed, pass it in an attribute the gate reads and deletes (inferred: `partition` is a free-form string and is in `params`, `lib/renderer/web-view/web-view-impl.ts` `buildParams`), and look it up in a main-side, one-shot map armed by a sender-gated IPC. |
| `src` validation / navigation (checklist 13) | The first load is `guest.loadURL(params.src)` on `did-attach` (`guest-view-manager.ts:141-143`). Later loads come from the **embedder renderer** through the `<webview>` methods (`loadURL`, `reload`, `goBack` …) – these call the guest from main without `will-navigate` firing (browser-initiated). | Require `params.src` to be empty or `about:blank` in the gate, then load through `BrowserTab.navigate` (the existing `browserNavigationPolicy.ts` sources and schemes). Keep `will-navigate`, `will-frame-navigate`, `will-redirect` and the session's `webRequest` filter (`browserAppRequestFilter.ts`) on the guest – they apply unchanged because the guest is an ordinary `webContents`. |
| New windows (checklist 11, 14) | `<webview>` defaults to `disablePopups: !params.allowpopups` (`guest-view-manager.ts:43`), and `ElectronBrowserClient::CanCreateWindow` returns before `setWindowOpenHandler` when popups are disabled (`shell/browser/electron_browser_client.cc:766-770`; same for link dispositions `electron_api_web_contents.cc:2405-2412`). | Erfana's page-opened tabs (025-FR-011) need the handler to run, so the gate sets `disablePopups: false` itself (never from the `allowpopups` attribute) and the guest keeps `setWindowOpenHandler` → Erfana's policy (today `BrowserTab.ts:185` and the registry). |
| Creation identity (ADR 0009 decision 5) | `web-contents-created` fires for the guest (type `webview`) after `will-attach-webview` and before `did-attach-webview` (`guest-view-manager.ts:105-144`). | `BrowserSessionRegistry.createView`'s "creation window" (`browserSessionRegistry.ts:16-22`) must be re-armed from the gate: arm in `will-attach-webview`, register the first `webview`-type contents in that session, otherwise it is refused and closed. |
| Main window still sandboxed | Probe check 6: main window stayed `sandbox: true`, `contextIsolation: true` on macOS and Linux (Linux with the OS sandbox off inside Docker). | Keep the stop rule; re-check on Windows and on real Linux with the OS sandbox on. |
| CSP | The inner element is an `<embed>` plugin; `object-src 'none'` (or `default-src 'none'` without `object-src`) blocks it (PR `docs/api/webview-tag.md` "Content Security Policy"; probe check 10). | Erfana's CSP (`src/renderer/index.html:8`) works unchanged via `default-src 'self'`. Add an explicit `object-src 'self'` so a later tightening of `default-src` does not silently blank every tab. `frame-src`/`child-src` no longer matter for the guest. |

### 1.2 Process isolation: Surface Embed guest vs today's `WebContentsView`

- **Same kind of object.** The guest is an independent top-level `content::WebContents` (`electron_api_web_contents.cc:1811-1818`; `components/surface_embed/guest_view_vs_surface_embed.md:99-111`), exactly like today's `WebContentsView` page. Only its pixels are joined into the host: the host renderer holds a `cc::SurfaceLayer` that references the guest's surface, and the GPU/viz process composites it (`guest_view_vs_surface_embed.md:28-33`, `README.md:21-79`). The host renderer never receives the guest's pixels or DOM.
- **Separate renderer process.** Process reuse is refused across browser contexts (`content/browser/renderer_host/render_process_host_impl.cc:4937`). The guest runs in the per-project session and the host in the default session, so they never share a process, whatever the site. Site isolation inside the guest is Chromium's normal top-level behaviour (inferred: no Surface Embed code changes `SiteInstance` selection; the old `<webview>` used guest-specific SiteInstances, the new one does not).
- **Sandbox.** The guest's OS sandbox follows its own `sandbox: true` preference (probe check 6 read it back). Not exercised on Linux (Docker `--no-sandbox`) or Windows.
- **Lifetime is decoupled** (`guest_view_vs_surface_embed.md:67-80`): the guest is kept alive by `keep_alive_` on attach (`electron_api_web_contents.cc:5360-5365`) and destroyed only when the element is removed or the embedder is destroyed (`guest-view-manager.ts:210-251`) – hence the "guest outlives a host reload" defect. Security consequence: a signed-in page can keep running invisibly. Use the `did-frame-navigate` workaround from `surface-embed-fixes.md` § 4.3.

### 1.3 Can the guest reach the embedder?

| Channel | Status | Source |
|---|---|---|
| `contentWindow`, `postMessage`, `window.parent`, `window.opener` | **Removed** – no frame relationship | `components/surface_embed/README.md:8-11`; `guest_view_vs_surface_embed.md:131-138`; PR `docs/breaking-changes.md` (46.0); probe check 1 (`contentWindow` is `undefined`, host has 1 frame) |
| `ipcRenderer.sendToHost` | Only with a preload; Erfana strips it | `guest-view-manager.ts:169-175` |
| Events forwarded to the embedder renderer | **Every** listed guest event is pushed to the host renderer, with page-controlled data: `console-message` (text), `context-menu` (params incl. selection text, link and image URLs), `page-title-updated`, `page-favicon-updated`, `update-target-url`, `found-in-page`, `will-navigate` … | `guest-view-manager.ts:161-166`; `lib/browser/web-view-events.ts` |
| Fullscreen | Guest fullscreen gives the **embedder's main frame user activation** and the `<webview>` then calls `requestFullscreen()` on its inner element | `electron_api_web_contents.cc:2686-2694`; `lib/renderer/web-view/web-view-impl.ts` (`enter-html-full-screen` branch); `electron_browser_client.cc` `IsFullscreenAllowedForUnfocusedWebContents` |
| Focus, cursor, pointer lock | Guest may request focus on the embed element and advance focus out of it; cursor and pointer lock go to the root view | `components/surface_embed/common/surface_embed.mojom:36-48`; `content/browser/surface_embed/surface_embed_connector_impl.cc:516-560` |
| Pixels | Guest draws only into its surface layer inside the embed box (probe checks 2, 4, 5; inferred from the `cc::SurfaceLayer` design) | `guest_view_vs_surface_embed.md:28-33` |

New, the other direction – **the host renderer can now drive the guest.** Through the `<webview>` element any script in Erfana's main world can call `executeJavaScript`, `insertCSS`, `loadURL`, `downloadURL`, `capturePage`, `printToPDF`, `sendInputEvent`, `paste`, `openDevTools`, `setUserAgent` … on the signed-in page (`lib/common/web-view-methods.ts`; dispatched with only an owner-frame check in `guest-view-manager.ts:309-382`). These go through Electron's **internal** IPC (`ipcMainInternal`), so Erfana's `registry.ts` sender gate and Zod schemas never see them. Today the renderer has no handle on a page at all. This is the largest change in the trust model.

Also new: **any frame of the main window** may create a raw `<embed type="application/x-chromium-surface-embed" data-content-id=…>` (renderer gate is the `webContents`-wide `webview_tag` preference, `shell/renderer/renderer_client_base.cc` PR hunk at ~430; `components/surface_embed/renderer/create_plugin.cc:16-30`). The browser attaches **any** guest whose 128-bit token it is given and silently detaches it from its current element (`components/surface_embed/browser/surface_embed_host.cc:114-167`). The token is the only capability, and Electron writes it into the `<webview>`'s **open** shadow root (`web-view-impl.ts`: `attachShadow({ mode: 'open' })`, `setAttribute('data-content-id', …)`), so any same-origin script in the host can read it. Erfana's main window has no cross-origin frames (CSP `default-src 'self'`; I found no `<iframe>` in `src/renderer/src`), so this is a defence-in-depth note, not an open hole.

### 1.4 Input spoofing and clickjacking

- **Page over Erfana UI:** not possible by drawing – the guest is clipped to its box, and hit testing is done by the browser process from the host's layer tree (probe check 3: a click on a host overlay never reached the guest). Exception: guest fullscreen fills the window and hides Erfana UI, so a page can then draw a fake Erfana surface (same risk as today; keep 'allowWithNotice' and Esc-to-exit, ADR 0011 decision 15).
- **Erfana UI over the page (now normal DOM):** a page can time a site request so that Erfana's prompt, toast or menu appears under a click aimed at the page. Keep the SEC-6 500 ms pointer guard (`docs/security.md` § Menu layer) as a DOM rule for every surface shown over or next to the page, and keep consent prompts in the toolbar, never over the page area.
- **Keystrokes going to the wrong place (new, highest impact):** (a) on unpatched Surface Embed, script `focus()` on an Erfana field leaves keys going to the page (probe check 8, macOS and Linux) – text typed into Erfana's prompt dialog or find bar would be delivered to the web page; (b) `inert` on the host is **not propagated** to the guest – `SurfaceEmbedConnectorImpl::is_inert_` is never updated after start-up (`TODO(crbug.com/493315755)`, `content/browser/surface_embed/surface_embed_connector_impl.h:262-264`; read at `.cc:623-625`), unlike `CrossProcessFrameConnector`; the Linux test confirmed `inert` did not move keys. So a modal dialog that relies on `inert` does not stop a focused page from receiving keys. Mitigation: ship only with the focus hand-back fix (or the `sendInputEvent`/`display:none` workaround from the Linux report), and have main drop guest keys in the guest's `before-input-event` while a modal is open (the existing router, ADR 0011 decision 11).
- `webContents.sendInputEvent` on the host never reaches the guest (probe check 3), so the host cannot synthesize page input that way – but it **can** through `<webview>.sendInputEvent` (see 1.3).

### 1.5 Permissions and navigation handlers on the guest

- The guest uses the pinned project session, so `hardenBrowserSession` (`browserSessionPolicy.ts:197-238`) applies unchanged: `keyboardLock` deny, `pointerLock` and `fullscreen` allow-with-notice, devices denied.
- **Gap (inferred):** the PR mirrors guest fullscreen by calling `requestFullscreen()` in the host document (default session). `installDefaultSessionPermissions` allows only video `media` there, so the mirror may be refused, or – if allowed – the `<embed>` becomes full-window instead of "fills the page area" (ADR 0011 decision 8). Test it; Erfana may need to handle `enter-html-full-screen` itself.
- `setWindowOpenHandler`, `will-navigate`, `will-frame-navigate`, `will-redirect`, `will-prevent-unload`, `login`, `certificate-error`, `select-client-certificate` and the CDP session attach to the guest `webContents` as today. Attach them in `did-attach-webview` (or `web-contents-created` for type `webview`) **before** the first load, i.e. before main calls `navigate`.

### 1.6 Erfana invariants – what changes

| Invariant (today) | Holds? | Change needed |
|---|---|---|
| Sender-gated IPC (`registry.ts`, `isTrustedSender`) | Yes for Erfana's channels; guest is not an app window and has no preload | Add: the `<webview>` API is a second, ungated control path. Shadow the dangerous guest methods in main on `did-attach-webview` (e.g. own-property `executeJavaScript`, `insertCSS`, `loadURL`, `downloadURL`, `capturePage`, `print`, `printToPDF`, `sendInputEvent`, `send`, `sendToFrame`, `setUserAgent`, `openDevTools`, `inspectElement` that throw unless a main-side flag is set). `guest-view-manager.ts:317,337` calls `guest[method]`, so an own property on the guest object should win (inferred – needs a test). Main keeps a private reference to the originals. |
| Untrusted fences (page text reaches the agent only fenced, via main) | Yes, if captures stay in main via CDP | Page data now also arrives in the renderer via forwarded events (`context-menu` selection text, `console-message`, titles). Treat as untrusted text: render with `textContent` only, never feed it to a prompt without the existing fence; rate-limit `console-message` handling (a page can flood it). |
| Per-project profile (ADR 0009/0010) | Yes (probe check 6) | Session chosen in the gate from main-side state; partition attribute ignored. |
| Navigation guards (`browserNavigationPolicy.ts`, `browserAppRequestFilter.ts`, baseline gate) | Yes on the guest | Gate requires empty `src`; registry creation window re-armed from `will-attach-webview`; keep the `webRequest` filter as the backstop for loads started through `<webview>.loadURL`. |
| Menu-layer frame scoping, `WindowViewStack` | Retired for the tab (menus become DOM) | Delete the layer only when nothing else uses it; keep its rules (data-only models, pointer guard, no consent prompts) as DOM rules. |
| "Renderer cannot name the shell / payload is data" style rules | Weakened | The renderer now owns the element that owns the page. Keep the main window's XSS surface minimal (CSP `script-src 'self'` already; consider Trusted Types) – a host XSS now equals control of every signed-in site. |
| Focus/keys routed by main (ADR 0011 decisions 11–14) | Partly | Main's `before-input-event` on the guest still sees keys first and app-menu shortcuts still fire (probe check 8, Linux). Host page key listeners never see guest keys. |

### 1.7 Threat table

"Today" = the page in a `WebContentsView`. "SE" = `<webview>` on Surface Embed (PR #54314).

| # | Threat | Today | With `<webview>` / Surface Embed | Mitigation |
|---|---|---|---|---|
| T1 | Guest page scripts the Erfana window (`parent`, `postMessage`, `opener`) | Impossible – separate top-level page | Impossible – no frame relationship (`README.md:8-11`, `guest_view_vs_surface_embed.md:131-138`) | None needed; regression-test it |
| T2 | Guest gets Node or an Erfana preload | Pinned prefs, no preload (`browserWebPreferences.ts`) | Attributes `preload`, `nodeintegration`, `webpreferences` can ask (`guest-view-manager.ts:32-74`) | Gate replaces **all** prefs with the frozen literal; probe check 6 passed |
| T3 | Guest lands in the wrong profile (default session or attacker partition) | Session set by main | `partition` attribute | Gate sets `session`, deletes `partition`; probe check 6 passed |
| T4 | Page loads `file:`, app entry or a network share | `browserNavigationPolicy` + request filter | Same on the guest, plus a new path: `<webview>.loadURL`/`src` from the renderer | Gate requires empty `src`; all loads through main; keep `webRequest` filter |
| T5 | Erfana renderer (XSS or bug) drives a signed-in page: runs JS, reads data, downloads, captures, types | **Not possible** – renderer has no handle; only sender-gated IPC to main | **Possible** – `<webview>` methods via Electron internal IPC (`web-view-methods.ts`; `guest-view-manager.ts:309-382`), outside Erfana's gate | Shadow dangerous guest methods in main (inferred technique, test it); keep host XSS surface minimal (CSP, Trusted Types); never render guest data as HTML |
| T6 | Another frame in the Erfana window steals or attaches a guest | n/a | Any frame of a `webviewTag` window can create a raw Surface Embed `<embed>`; a known token attaches any guest (`surface_embed_host.cc:114-167`); token sits in an open shadow root | No cross-origin frames in the main window (CSP `default-src 'self'`); keep it that way; add a lint/test that the main document has no `<iframe>`/`<embed>`/`<object>` outside the `<webview>` |
| T7 | Keys meant for Erfana go to the page (secret or prompt text typed into a web page) | Main key router; focus moves are native | Script `focus()` does not take keys back (unpatched); `inert` not propagated (`surface_embed_connector_impl.h:262-264`) | Ship only with fix aa9ec29b83 or the synthetic-click workaround; drop guest keys in the guest's `before-input-event` while a modal or Erfana field should own focus; e2e test "type after focus()" |
| T8 | Page draws over Erfana UI (fake prompt) | Native view is on top of the DOM; Erfana surfaces need a still picture or menu layer | Page is clipped to its box; Erfana DOM can sit above it | Keep consent prompts in the toolbar, not over the page; fullscreen keeps 'allowWithNotice' + Esc |
| T9 | Page times a request so Erfana UI pops up under the user's click (clickjacking) | Menu layer has a 500 ms pointer guard (SEC-6) | Surfaces are ordinary DOM; no guard unless rebuilt | Rebuild the 500 ms guard as a DOM rule for every surface appearing over or beside the page |
| T10 | Guest fullscreen gives the host user activation / takes the window | Page fills the page area (`disableHtmlFullscreenWindowResize`) | Host main frame gets user activation and `<embed>` asks for DOM fullscreen (`electron_api_web_contents.cc:2686-2694`) | Test; handle `enter-html-full-screen` in Erfana to keep "fills the page area"; keep fullscreen 'allowWithNotice' |
| T11 | Page data floods or leaks into the Erfana renderer | Events go to main only | `console-message`, `context-menu` (selection text), titles, favicons, URLs pushed to the renderer (`web-view-events.ts`) | Render as text; rate-limit; keep agent captures in main with fences |
| T12 | Signed-in page keeps running unseen after Erfana's UI reloads | Views are owned by main | Old guest leaks on host reload (defect 3) | `did-frame-navigate` workaround (`surface-embed-fixes.md` § 4.3); test |
| T13 | Popups bypass the window-open policy | `setWindowOpenHandler` on every view | With default `disablePopups`, `window.open` returns null before the handler (`electron_browser_client.cc:766-770`) – safe but breaks 025-FR-011 | Gate sets `disablePopups: false` itself; `setWindowOpenHandler` on the guest; registry adoption tested |
| T14 | Unregistered `webContents` slips past the baseline exemption | Identity registry with a creation window | Guest is created by Electron from a renderer request | Arm the registry slot in `will-attach-webview`; refuse a `webview`-type contents no gate armed |
| T15 | Compromised guest renderer escapes to Erfana's renderer | Separate process, different browser context | Same: different browser context, never the same process (`render_process_host_impl.cc:4937`); Surface Embed is designed as the narrow-API option (`guest_view_vs_surface_embed.md:125-129`) | Keep OS sandbox on; Electron security releases within 14 days (025-NFR-002) |
| T16 | Draft code risk – Surface Embed is new and the PR unreviewed | Stock, years of hardening | Feature is off by default in Chromium 155 (`components/surface_embed/common/features.cc:13`), switched on by the PR (`shell/browser/feature_list.cc` hunk); upstream TODOs remain (inert, screen rects, AX node id, detach notify `surface_embed_host.cc:304-305`) | Wait for a stable Electron release; re-review the final diff before adoption |


## 2. Accessibility

S = `/Users/marcinobel/Projects/erfana-electron-build/electron-src/src`. None of the Erfana fix patches touch accessibility. No real screen reader has been run on any OS yet.

### 2.1 How the guest's tree joins the window (all platforms)

1. **Renderer.** The `<embed>` plugin sends its element's node id to the browser over `SetParentAccessibilityInfo` (`S/components/surface_embed/renderer/surface_embed_web_plugin.cc:132-172`; `S/components/surface_embed/common/surface_embed.mojom:98-102`), at start-up (`:121-123`) and when accessibility switches on (`:35-47`, `:128-130`). It uses the DOM node id as the accessibility id – the code calls this a workaround with an open TODO and warns that a half-stitched tree "crashes AX consumers" (`:144-167`).
2. **Browser host.** `SurfaceEmbedHost::SetParentAccessibilityInfo` validates the id (`ReportBadMessage` on a bad one) and adds the host frame's tree id (`S/components/surface_embed/browser/surface_embed_host.cc:256-278`); info that arrives before attach is replayed (`:158-162`).
3. **Connector.** `SurfaceEmbedConnectorImpl::UpdateAccessibilityTree` tells the host frame to stitch the guest's tree at the embed node, only if that frame is in the parent's page (`S/content/browser/surface_embed/surface_embed_connector_impl.cc:827-870`). It re-stitches on a new guest main frame (`:51-66`), a new view (`:800`) and new parent info (`:876-886`); detach clears it (`:131-133`).
4. **Blink.** `SetChildTree` turns the embed node into a leaf that points at the child tree (`S/third_party/blink/renderer/modules/accessibility/ax_object.cc:7877-7888`, `7092-7110`, `1417-1425`).
5. **Reverse link.** For an embedded page, `RenderFrameHostImpl::GetParentAXTreeID` returns the connector's parent and `AccessibilityIsRootFrame` is false (`S/content/browser/renderer_host/render_frame_host_impl.cc:14680-14690`, `4285-4290`).
6. **Shared traversal.** From here the same cross-tree code as out-of-process iframes is used (`S/ui/accessibility/platform/browser_accessibility.cc:1996`, `2129-2144`; events and native-window lookups go through the root manager, `browser_accessibility_manager.cc:1929-1984`). I found no Surface Embed-specific code in `ui/accessibility` or `content/browser/accessibility`.

**Who switches accessibility on for the guest.** Switching it on for one page does not reach embedded pages; only process-wide or per-profile switches do (`S/content/browser/web_contents/web_contents_impl.cc:2211-2250`). All the triggers Erfana meets are process-wide: macOS VoiceOver (`S/electron/shell/browser/mac/electron_application.mm:270-298`), Windows `WM_GETOBJECT` (`S/electron/shell/browser/native_window_views_win.cc:314-325`), Linux Orca detection (`S/content/browser/accessibility/browser_accessibility_state_impl_auralinux.cc:196-221`), `app.setAccessibilitySupportEnabled` (`S/electron/shell/browser/api/electron_api_app.cc:1334, 1354`). The Linux test matches: AT-SPI showed only the window frame until `setAccessibilitySupportEnabled(true)`.

**Focus and pointer.** When the guest has focus the host's focused frame tree becomes the guest's (`surface_embed_connector_impl.cc:310-330`; `web_contents_impl.cc:10016-10024`), so screen-reader focus follows keyboard focus into the page (inferred). The focus hand-back defect therefore also leaves screen-reader focus stuck in the page (inferred). Hit tests on the stitched node are passed into the guest tree (`render_frame_host_impl.cc:14770-14802`); the immediate answer is the embed container, the follow-up hover resolves inside the page (inferred).

### 2.2 Per platform

| Platform | What the embed container is | Evidence so far | Known or likely gaps |
|---|---|---|---|
| macOS (VoiceOver) | Generic group (`S/ui/accessibility/platform/ax_platform_node_cocoa.mm:778`, inferred AXGroup); a node holding a child tree is never collapsed as an empty group (`S/ui/accessibility/platform/browser_accessibility_cocoa.mm:457-461, 776-782`) | Chromium's internal tree has the guest (probe check 11: 91 of 179 lines). OS tree **not read** (macOS refused `osascript` assistive access) | VoiceOver never run; rotor (headings, links, form controls) across the boundary untested |
| Windows (UIA, NVDA, JAWS) | Group (`ROLE_SYSTEM_GROUPING`, `IA2_ROLE_SECTION`, UIA Pane) when it has children – comments say JAWS and NVDA otherwise do not see `<embed>` content (`S/ui/accessibility/platform/ax_platform_node_win.cc:1109-1114, 6802-6812, 7353-7363`) | None | Every embedded object also gets `STATE_SYSTEM_UNAVAILABLE` (`ax_platform_node_win.cc:8205-8209`) – NVDA/JAWS may say "unavailable" or skip it (inferred). Browse-mode virtual buffer across the boundary untested |
| Linux (AT-SPI, Orca) | `ATK_ROLE_EMBEDDED` (`S/ui/accessibility/platform/ax_platform_node_auralinux.cc:2796-2797`) | **AT-SPI tree read from outside the app, X11 and Wayland:** `embedded` → `document web "SE probe guest"` → heading, field, drop-down, button, link (88 guest items) | Orca never run; nothing spoken |

### 2.3 Gaps that apply everywhere

- The node-id workaround and its crash warning (`surface_embed_web_plugin.cc:144-167`).
- **Unnamed container.** Electron's `<embed>` sits in an open shadow root with `tabIndex = 0` and no accessible name (`S/electron/lib/renderer/web-view/web-view-impl.ts:39-57`). Erfana should wrap the `<webview>` in a named landmark (`role="region"`, `aria-label` = page title or "Web page") – inferred fix.
- **Hide and show** (inferred): with `display:none` the plugin is destroyed and the page told it is hidden (probe check 9), so the stitch point disappears; re-stitching relies on a map keyed by node id (`S/third_party/blink/renderer/modules/accessibility/ax_object_cache_impl.cc:6991-6997`). Test reading after a tab switch.
- **Host reload** (inferred): the leaked old guest (defect 3) keeps a stitch to a dead node until new parent info arrives.
- **Per-page accessibility features** (inferred): anything turned on for one `webContents` only (event recording, `web_contents_impl.cc:6478` TODO) would miss the guest.
- Upstream tests cover only Chromium's internal tree (`S/components/surface_embed/browser/surface_embed_plugin_browsertest.cc:1245-1275`; `S/content/browser/surface_embed/surface_embed_connector_impl_browsertest.cc:1242, 1335, 1402, 1435, 1496`); none cover an OS tree.
- Compared with today: a `WebContentsView` page is a separate native view, so screen readers reach it as a sibling of Erfana's UI and the reading order between toolbar and page depends on the native view order. Under Surface Embed the page sits **inside** Erfana's document at the `<webview>`'s DOM position, so reading order and landmarks follow the DOM (inferred – an improvement, which the recommendation counted on).

## 3. IME and keyboard

### 3.1 Who gets a key first

The page has no native view of its own: it is a `RenderWidgetHostViewChildFrame` shown by the host's `<embed>` (`S/components/surface_embed/guest_view_vs_surface_embed.md:28-33, 140-144`). Every OS key lands on the host's native view, which forwards it to the focused widget: macOS `GetFocusedRenderWidgetHost` (`S/content/browser/renderer_host/render_widget_host_view_mac.mm:2094-2129`), Windows and Linux `GetFocusedWidget()` (`S/content/browser/renderer_host/render_widget_host_view_base.cc:102-106`). The lookup follows the host's focused frame tree (`web_contents_impl.cc:4879`, `10017-10025`), which the connector points at the guest when it takes focus (`surface_embed_connector_impl.cc:310-345`). The host's `<embed>` input handler returns "not handled" (`S/components/surface_embed/renderer/surface_embed_web_plugin.cc:268-272`), so **the host page never sees keys that go to the guest** (matches macOS and Linux probe check 8).

Order for a key while the guest has focus:

| Step | Who | Can stop the key? | Source |
|---|---|---|---|
| 1 | Guest's exclusive-access manager (fullscreen, pointer lock) | Yes | `S/content/browser/renderer_host/render_widget_host_impl.cc:1841, 1864`; `S/electron/shell/browser/api/electron_api_web_contents.cc:2040` |
| 2 | `before-input-event` on the **guest's** `webContents` only | Yes – `preventDefault` there and the page never sees it | `electron_api_web_contents.cc:2588-2607` |
| 3 | The page itself | Yes – its own `preventDefault` | – |
| 4 | App menu, only if the page did not consume it | – | `render_widget_host_impl.cc:2735-2743`; guest forwards to host `electron_api_web_contents.cc:2548-2555`; macOS `NSApp mainMenu performKeyEquivalent` (`electron_api_web_contents_mac.mm:37-90`); Windows/Linux `owner_window()->HandleKeyboardEvent` (`electron_api_web_contents.cc:2565-2584`) |

- **Cmd keys on macOS** go to the page first unless macOS reserves them (`S/content/app_shim_remote_cocoa/render_widget_host_view_cocoa.mm:1362-1412`); Fn/Globe shortcuts go straight to the menu (`:1600-1618`).
- **Copy, paste, select all** from the macOS menu go to the focused page (`render_widget_host_view_cocoa.mm:2906-2926`; `render_widget_host_view_mac.mm:576-580, 2453-2457`). On Windows/Linux `host.webContents.copy()` reaches the focused inner page (`web_contents_impl.cc:6974-6983, 12766-12772`) – inferred, not run.
- **Escape in fullscreen** (inferred): Chromium offers Escape to outer delegates via `GetOuterWebContents` (`web_contents_impl.cc:4732-4758`), which is empty for a Surface Embed guest (`:9943-9945`, `surface_embed_connector_impl.cc:271`). The host's delegate never gets it; Electron's guest-side fullscreen handler runs first anyway.
- **Tab out of the page** works (`WebContentsViewChildFrame::TakeFocus`, referenced at `surface_embed_host.cc:228-231`; probe check 8 walked 10 steps both ways) – an improvement over today, where Tab wraps inside the page and F6 is the only way out (ADR 0011 probe results, decision 14).

### 3.2 Focus back to Erfana by script

- **Unpatched:** a blur of the `<embed>` is ignored (`TODO(crbug.com/508638062)`), so `focus()` on an Erfana field leaves keys **and IME** going to the page (probe check 8, both OSes).
- **Erfana's fix** (Chromium commit aa9ec29b83 in S, `surface_embed_host.cc:218-236` → `surface_embed_connector_impl.cc:365-376`) hands focus to the host on a non-page blur; it ignores window-focus blurs (`surface_embed_host.cc:213-216`) and blurs during a pending focus request (`:205-211`). Not compiled or run.
- **`inert` does not block the page** (`surface_embed_connector_impl.h:262-264`, `TODO(crbug.com/493315755)`).
- Workarounds that worked on Linux without a patch: a synthetic click from main on the host page (`webContents.sendInputEvent`), then `focus()`; or `display:none` on the `<webview>` for a moment. Note `display:none` detaches and re-attaches the plugin (probe check 9), so it costs a re-stitch of the accessibility tree.

### 3.3 IME

- The guest uses the **host's** `TextInputManager` (`web_contents_impl.cc:6583-6600`; `surface_embed_connector_impl.cc:187-190`), so composition, candidate window and caret go through the host's native view: macOS `NSTextInputClient`, Windows TSF/IMM, Linux ibus/fcitx (X11) or Wayland `text-input`.
- Composition target: macOS uses the key-event widget during a key press, else the active widget (`render_widget_host_view_mac.mm:590-594`); Windows/Linux the active widget (`S/content/browser/renderer_host/render_widget_host_view_aura.cc:1572-1600`).
- Caret and candidate position: page coordinates are converted to window coordinates (`S/content/browser/renderer_host/text_input_manager.cc:74-89, 209, 223, 274, 376, 437`; `S/components/input/child_frame_input_helper.cc:111-122`). Under CSS scale only the corner is converted – width and height stay unscaled (`text_input_manager.cc:79-86`), so the candidate window can be slightly off at Phone/Tablet scale (inferred; Erfana uses the debugging-protocol scale anyway).
- Stale screen position: when the element moves, the guest's screen position is not pushed (`TODO crbug.com/496266440`, `surface_embed_connector_impl.cc:729-731`) – the candidate window or pop-ups may appear at an old spot after a panel move (inferred, untested).
- I found no Surface Embed-specific IME code or IME tests. Only a scripted composition (`Input.imeSetComposition`) passed on Linux (probe check 12); no real input method has been run on any OS.

### 3.4 Risks for Erfana's shortcuts

| Risk | Why | Mitigation |
|---|---|---|
| Host-window `before-input-event` misses keys while the page has focus | Step 2 runs on the guest only | Install the key router (`browserKeyRouter.ts`, ADR 0011 decision 11) on every guest at `did-attach-webview` |
| Page swallows Cmd/Ctrl+F, L, W, T before the menu | Step 3 precedes step 4 | Reserve Erfana's keys in the guest-side hook (as today) |
| `setIgnoreMenuShortcuts` (ADR 0011 decision 12) still needed? | Menu now runs only for keys the page leaves alone (step 4) | Re-measure; the router's own Cmd+C/V/… may become unnecessary on macOS |
| Find bar, palette, address bar opened by shortcut do not get keys | Focus hand-back defect | Fix aa9ec29b83 upstream, or the synthetic-click workaround |
| Esc in fullscreen not seen by host | Inferred, above | Keep handling Esc in the guest-side hook |
| Modal dialog does not stop typing into the page | `inert` not propagated | Drop guest keys in the guest hook while a modal is open; block pointer with an overlay |
| IME candidate window misplaced | Stale screen position; scale | Manual IME runs on all OSes after panel moves |

## 4. Windows and Linux specifics

S = `/Users/marcinobel/Projects/erfana-electron-build/electron-src/src`.

### 4.1 No platform gate

- The only `BUILDFLAG(IS_*)` branches in SE code are for Android (`S/content/browser/surface_embed/surface_embed_connector_impl.cc:33, 681`; tests `S/components/surface_embed/browser/surface_embed_plugin_browsertest.cc:374, 1240, 1278`). Nothing is Windows-, Linux- or Mac-only.
- `kSurfaceEmbed` is off by default in Chromium 155 (`S/components/surface_embed/common/features.cc:13`); the PR turns it on everywhere (`S/electron/shell/browser/feature_list.cc`, PR hunk, "disabled by default before Chromium 156"). No flag can turn it on in Electron 44–46 (recommendation § 3).

### 4.2 Drawing – one mechanism on every OS

- On attach the guest's own native view is replaced by a child-frame view (`S/content/browser/web_contents/web_contents_impl.cc:3564-3583`). The guest has **no HWND (Windows window handle), no X11 window and no Wayland surface** of its own; `GetNativeView()` returns the host's (`S/content/browser/web_contents/web_contents_view_child_frame.cc:97-99`; `S/content/browser/renderer_host/render_widget_host_view_child_frame.cc:389-395`).
- The guest's frames go into a compositor layer in the host page (`S/components/surface_embed/renderer/surface_embed_web_plugin.cc:291-295`), merged by viz like an out-of-process iframe. Nothing depends on the GPU – which is why the no-GPU Linux container worked (inferred from code plus the Linux test).
- **Windows DirectComposition** (the OS compositor used for video overlays): no SE-specific code. Video overlays from embedded pages inherit the host's position and clip (`S/components/viz/service/display/overlay_dc_unittest.cc:4028, 4075, 4128, 4181`), so SE video overlays should behave like iframes – inferred, untested.
- Screen capture of a tab: Chromium notes that SE pages share one native view (`S/content/browser/media/capture/web_contents_frame_tracker.cc:425-430`).
- Consequence for Erfana (inferred): all of today's per-OS native-view work – the menu layer being off on Windows, the Wayland Select-outline windows, `WindowViewStack` – has no counterpart under SE. The Linux test showed Wayland behaving exactly like X11.

### 4.3 Pop-ups, drag and drop, pointer, coordinates

- `<select>`: only macOS uses a native pop-up (`web_contents_view_child_frame.cc:299-315`); Windows and Linux draw it in Chromium, anchored to the host window. The Linux test confirmed the right place on X11 and Wayland; upstream test `HtmlPopupOnSurfaceEmbeddedPage` (`surface_embed_plugin_browsertest.cc:1220`).
- Right-click goes to the guest's own handler (`web_contents_view_child_frame.cc:285-293`) – Erfana's context menu code must listen on the guest `webContents` (as today).
- Dragging out of the guest is handed to the host window (`:251-256`, `:318-330`). Drops cannot navigate the guest (`can_accept_load_drops = false`, `S/electron/shell/browser/api/electron_api_web_contents.cc:1831`). Dropping files into the guest has no SE test (inferred risk).
- Pointer lock goes to the host's root view (`surface_embed_connector_impl.cc:199-218, 541-560`).
- The guest's screen position is the host view origin plus the element box (`render_widget_host_view_child_frame.cc:317-347`). Wayland's unknown window origin is the host's existing limit, not a new one (inferred).
- **Known gap:** when the element moves, screen positions are not re-sent to the guest subtree (`TODO(crbug.com/496266440)`, `surface_embed_connector_impl.cc:729-731`). Pop-ups and IME candidate windows of frames inside the guest may appear at an old spot after a panel drag (inferred).

### 4.4 Display scaling (DPI) and zoom

- The guest's device scale factor is copied from the host page (`surface_embed_web_plugin.cc:338`) and converted in the connector (`surface_embed_connector_impl.cc:709-727`, `232-240`). Windows per-monitor DPI and moving between monitors should follow the host (inferred; no upstream test changes the scale at run time – the tests force 1.5, `surface_embed_plugin_browsertest.cc:62, 192, 375`). Fractional Wayland scaling is tested nowhere.
- Hard-coded in the plugin: `compositing_scale_factor = 1.0f` (`surface_embed_web_plugin.cc:360` – soft picture when scaled above 100 % by CSS) and `cursor_accessibility_scale_factor = 1.0f` (`:361`, macOS only). An open list of properties not yet wired, including CSS zoom, is at `:307-315`.
- The PR deletes `WebViewGuestDelegate`, which kept the guest's zoom in step with the host's; zoom now comes only from the host widget (`:332`). Erfana's per-tab zoom (Cmd/Ctrl +/–) needs a re-test (inferred).
- The PR drops off-screen rendering for guests (a guest in an off-screen window is not rendered off-screen) – irrelevant to Erfana's main tab, relevant only if agent-only off-screen tabs are ever built.

### 4.5 Upstream CI and coverage (public GitHub, read as data)

- PR #54314: draft, last updated 2026-09-24, merge conflicts.
- Run 36056188399 (the test builds Erfana downloaded; head 63a2ffc, `d2ebbd30` only re-formats build files): all builds green; Linux x64/arm64/asan/ubsan and macOS arm64 tests fail only on 3 guest-lifetime tests ("cpp heap … does not retain an attached guest through its embedder", "… disposes frame wrappers when an attached guest wrapper is destroyed", "WebContentsView ignores native updates after an externally owned webContents is destroyed"). Windows tests were cancelled in that run.
- Later run 36058162552: patch application and lint fail; Windows tests fail only on the same 3 lifetime tests (about 87 webview tests passed on two Windows x64 shards).
- **The Wayland CI shard does not run `spec/webview.spec.ts`** – upstream Wayland coverage of SE `<webview>` is essentially nil.
- Old platform skips remain: `document.visibilityState` skipped on Windows (`spec/webview.spec.ts:224`), a DevTools test on Windows arm64 (`:371`), fullscreen branches (`:629, 644, 664`).

**Bottom line:** I did not find a Windows- or Linux-specific SE defect in the source I read. The risk is missing coverage: video overlays (DirectComposition), run-time DPI changes, fractional Wayland scaling, GNOME/KDE, file drops, IME candidate placement, Linux x64 and any real Windows run.


## 5. Tests that must pass before shipping

Run on: macOS arm64, Windows x64 (+ arm64 if shipped), Linux x64 on X11 and on GNOME Wayland, with a real GPU and the OS sandbox on, unless a row says otherwise. "Probe" = `.local/downloads/electron-surface-embed-pr54314/probe-app/` (`--checks=<id>`); "e2e" = a new Playwright test in Erfana (`npm run test:e2e`, Linux headless `npm run test:e2e:linux`); "manual" = a person with the tool.

### 5.1 Security

| # | Test | Pass when | How to run |
|---|---|---|---|
| S1 | Hostile attributes | `preload`, `nodeintegration`, `partition`, `webpreferences="sandbox=no,contextIsolation=no,webSecurity=no"`, `blinkfeatures`, `plugins`, `allowpopups`, `useragent`, `httpreferrer` all ignored; guest prefs deep-equal `BROWSER_WEB_PREFERENCES` + session | Probe `--checks=6` extended; Erfana unit test on the gate function; e2e reading `guest.getLastWebPreferences()` |
| S2 | Session pinning **(stop)** | Cookie set in the guest is in the project profile, 0 in default and in any `persist:*` | Probe `--checks=6`; e2e with two projects |
| S3 | `src` gate | A `<webview>` with `file:///etc/hosts`, the app entry, `\\host\share`, `javascript:` or any non-empty `src` gets no guest | Probe `--checks=6`; unit test |
| S4 | Renderer-driven navigation | `<webview>.loadURL('file:///…')` / app entry from the host is refused (request filter) | e2e: call it via `executeJavaScript` on the host |
| S5 | Guest method shadowing | `executeJavaScript`, `insertCSS`, `downloadURL`, `capturePage`, `printToPDF`, `sendInputEvent`, `send` from the host reject; main's own calls work | e2e from the host page |
| S6 | No guest→host channel | In the guest: `window.parent === window`, `window.opener === null`, `top === self`; host: `webview.contentWindow === undefined`, host frame count 1 | Probe `--checks=1`; e2e |
| S7 | Main window locked down **(stop)** | Host `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`; `webviewTag` true only for the `main` kind; menu layer/preview/rasterize/PDF refuse `<webview>` | Unit test on each window factory; e2e |
| S8 | Raw embed in a sub-frame | A same-origin `srcdoc` iframe in the host cannot create a Surface Embed `<embed>` (or the main document has no sub-frames at all) | e2e + a lint/test that the main document has no iframes |
| S9 | Popups | `window.open` and `target=_blank` reach Erfana's handler; disallowed ones denied; adopted tab registered | Existing 025-FR-011 e2e on the new engine |
| S10 | Registry identity | A `webview`-type contents created without the gate arming the slot is closed | Unit test on `BrowserSessionRegistry` |
| S11 | Permissions | Every permission class (allow, notice, ask, deny) behaves as today; prompts appear in the toolbar | Existing permission e2e on the new engine |
| S12 | Keystroke misdirection | After the guest field has focus, a shortcut that focuses an Erfana field (find, palette, address bar, prompt dialog) sends the next typed text to Erfana, 0 characters to the page; same with a modal open | Probe `--checks=8,8b,8f`; e2e with real keys (`xdotool` on Linux, manual on macOS/Windows) |
| S13 | Pointer guard | A permission prompt or toast shown under the pointer ignores presses for 500 ms | e2e |
| S14 | Fullscreen | Guest fullscreen fills the page area only; Esc leaves; host gets no fullscreen it did not ask for | Probe + e2e; manual on each OS |
| S15 | Host reload leak | After 4 host reloads, 0 old guests alive | Probe `--checks=7b` (with the workaround on) |
| S16 | Debugger teardown **(stop)** | 50 close cycles with CDP attached, no crash | Probe `--checks=7,7c --cycles=50` |
| S17 | CSP | Host with Erfana's CSP + `object-src 'self'` shows the guest; `object-src 'none'` blanks it (documents the trap) | Probe `--checks=10` |
| S18 | Event data as text | A page title/console message containing `<img src=x onerror=…>` is shown as text and never runs | e2e |

### 5.2 Accessibility

| # | Test | Pass when | How to run |
|---|---|---|---|
| A1 | Chromium tree | Guest heading, field, drop-down, button, link under the embed node | Probe `--checks=11` (`chrome://accessibility` dump) |
| A2 | macOS OS tree | Guest nodes under the window in the macOS tree | Grant the terminal Accessibility permission (System Settings → Privacy & Security → Accessibility), then probe `--checks=AXP`, or Accessibility Inspector (Xcode) |
| A3 | VoiceOver | VO+arrows reads toolbar → page → status bar in DOM order; rotor lists page headings, links, form controls; focus into and out of the page is announced | Manual, Cmd+F5 |
| A4 | Windows UIA tree | Page under the `<webview>` group, not marked unavailable | Accessibility Insights for Windows or `inspect.exe` (Windows SDK) |
| A5 | NVDA and JAWS | Browse mode reads the page; Tab into and out of the page; container not announced "unavailable" | Manual (NVDA free; JAWS demo) |
| A6 | Linux AT-SPI | Same tree as the Linux probe | Probe `--checks=11,AXP` with the a11y bus on (`dbus-send … org.a11y.Status IsEnabled true`) |
| A7 | Orca | Orca reads the page on X11 and GNOME Wayland | Manual |
| A8 | Hide/show and reload | After tab switch (`display:none`/show) and host reload, the screen reader still reads the page | A1/A6 dump before and after; manual spot check |
| A9 | Landmark name | The page region has an accessible name | e2e with Playwright `accessibility` snapshot of the host |
| A10 | No worse than today **(stop)** | Same pages read at least as well as on the `WebContentsView` build (stop rule) | Side-by-side manual run |

### 5.3 IME and keyboard

| # | Test | Pass when | How to run |
|---|---|---|---|
| K1 | Key order | Guest `before-input-event` sees Cmd/Ctrl+F before the page; `preventDefault` there stops the page; app menu fires for keys the page ignores | Probe `--checks=8,8os`; manual on macOS/Windows |
| K2 | Reserved shortcuts | Every ADR 0011 reserved key (tab switch, focus panel, F6, Cmd+Q/H/M, copy/paste/undo) works with focus in the page | e2e with real keys (Linux), manual (macOS, Windows) |
| K3 | Focus hand-back | See S12 | – |
| K4 | Tab traversal | Tab and Shift+Tab move host → page → host both ways | Probe `--checks=8` |
| K5 | Japanese, Chinese, Korean **(stop)** | Compose and commit in a guest field; candidate window next to the caret, also after a panel move and at Phone scale | Manual: macOS Kotoeri/Pinyin; Windows MS-IME; Linux ibus-mozc and fcitx5 on X11 and GNOME Wayland |
| K6 | Polish and dead keys | Polish Programmer's AltGr letters, `´`+`e` dead keys | Manual on each OS |
| K7 | IME then shortcut | With a composition open, Esc cancels the composition, not an Erfana action (router's IME flag) | Manual |
| K8 | Scripted composition | `Input.imeSetComposition` + `insertText` reaches the guest | Probe `--checks=12` |

### 5.4 Platform

| # | Test | Pass when | How to run |
|---|---|---|---|
| P1 | All 12 probe checks on Windows x64 and arm64 | As macOS/Linux; check 2 (DOM menu over a live page) matters most – Erfana's menu layer is off on Windows | Probe on a real Windows machine (`windows-test-handoff.md`) |
| P2 | Linux x64, real GPU | Checks 1–12 pass on X11 and GNOME/KDE Wayland with the OS sandbox on | Probe without `--no-sandbox` on a desktop machine |
| P3 | Per-monitor and fractional DPI | Moving the window between a 100 % and a 150 % (Windows) / 1x and 2x (macOS) / fractional (GNOME 125 %) monitor keeps the page sharp, input aligned, pop-ups placed | Manual |
| P4 | `<select>` and other pop-ups | Open at the right spot on all OSes, also after a panel move (stale screen rects TODO) | Probe `--checks=13,14` + manual after a move |
| P5 | Resize smoothness at 60 Hz+ | 0 frames with a gap in a 5 s drag | Probe `--checks=4` on a 60/120 Hz monitor |
| P6 | Transform scale | Use the debugging-protocol scale; CSS transform path not used | Probe `--checks=5,5b,5c` |
| P7 | GPU loss / software fallback | Kill the GPU process (`chrome://gpucrash` in a test build); page recovers | Manual |
| P8 | Crash recovery | Guest renderer crash shows Erfana's crashed page; reload works | Probe `--checks=7`; existing crash e2e |

## 6. Limits of this report

- Read from source only; no build, no run. The two Chromium fixes in the tree are uncompiled.
- Electron PR is a draft; the shipped design may differ. Re-check against the final diff.
- Source citations are to Chromium 155.0.8046.0 + PR head `d2ebbd30` (plus Erfana's fix commits in the Chromium tree); upstream line numbers will drift.
- Accessibility, IME and Windows sections rest on code reading plus the macOS/Linux probes; no screen reader, real input method or Windows machine was used.
- Sections 2–4 were researched by three parallel sub-agents from the same source tree; I checked a sample of their citations (paths and key lines) but not every line number.
