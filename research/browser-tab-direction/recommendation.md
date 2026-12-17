# Browser tab direction – recommendation

**Date:** 2026-12-17 · **For:** the owner of Erfana · **Builds on:** three research reports and their adversarial checks (see Sources)

## 1. Bottom line

- **Do not build our own browser engine.** Build our own *layer* on stock (unmodified) Electron, and move the web page *inside* Erfana's screen.
- **This week:** download the Surface Embed test builds before **2026-12-23 20:38 UTC** and test them on macOS, Windows and Linux – if you agree.
- **Next 3–5 weeks:** draw Select mode inside the page, and put all browser code behind one swappable layer ("BrowserSurface").
- **In parallel, 1–2 weeks:** a `<webview>` proof of concept with hard pass/fail tests and stop rules.
- **If it passes:** move the tab to `<webview>` and delete most of the ~15 workarounds. If it fails: show a live picture under menus instead of a frozen one.
- **Later (mid-2027 or later):** switch to Surface Embed when Electron ships it – a swap, not a rewrite.
- **Why:** every app that feels smooth keeps the page inside its own screen; every app that keeps it as a separate native layer, as we do, carries the same duct tape.

## 2. Why the browser feels glitchy today

Each tab shows its page in a **separate native view** (a `WebContentsView` – a window-like layer Electron places on top of Erfana's screen). Erfana cannot paint over that layer, and cannot move it in the same frame as the rest of the app. That one fact causes the symptoms:

- **Menus, toasts and dialogs** cannot sit over a live page, so Erfana swaps in a still picture or draws them in extra see-through layers.
- **Dragging and resizing panels** moves the page one frame late – visible gaps and "swimming".
- **Select mode** draws its outline in see-through helper windows that lag behind scrolling and need Linux (Wayland) special cases.
- **Keys and focus** are re-routed by hand.

About 15 workarounds exist for this one reason. Speed is not the problem (the Select outline reacts in about 25 ms) – where the page lives is.

## 3. What we learned

| Question | Finding |
|---|---|
| What do smooth apps do? | Put the page **inside their screen** as an ordinary element (`<webview>`): Responsively (on Electron 44, like us), Polypane, Obsidian, Ferdium, Wave. Menus are normal UI; drag and zoom are normal layout. |
| What do glitchy apps do? | Keep a **separate native layer**: VS Code, Figma, Cursor, Claude desktop. All needed still pictures, extra layers or z-order juggling. VS Code hides the page behind a screenshot under every menu. |
| Selection tools? | Everyone draws them **inside the page**, in both models – the only way an outline stays glued while scrolling. |
| Why does Electron say "avoid `<webview>`"? | A 2018 stability warning, not a ban. The tag is still maintained in 44 and 45. Expect one or two `<webview>` bugs per Electron major version. |
| Fork Electron or Chromium? | **No.** Electron 44 had 38 releases in 16 weeks, 21 with security fixes – a three-OS rebuild about weekly. Upkeep 8–15 person-days a month. |
| Second engine (CEF, WebView2, WKWebView)? | **No.** Still a separate native layer, plus a second engine to patch. |
| Streamed hidden Chrome? | **No.** Measured 62–79 ms click to picture (limit 50 ms), about two CPU cores per tab, drop-downs missing. |
| Off-screen rendering (we paint a picture of the page)? | **No** for the main tab: screen readers get nothing, Asian-language typing lacks an API in Electron 44, every native widget must be rebuilt. Possible later for agent-only tabs. |
| What is Surface Embed? | Chromium's new way to draw a page as a layer inside the app's page. Electron's draft change #54314 rebuilds `<webview>` on it. Nothing new for overlays; it adds a long-term future and better screen-reader support. |
| All three OSes? | **Yes, in Chromium** – no macOS, Windows or Linux restrictions found. Test builds for all three exist (CI run 36056188399), downloadable until 2026-12-23. The earlier "Windows only" note looked at the wrong CI run. |
| When in stable Electron? | Electron 48 (~May 2027) at the earliest, likely later (inferred). Idle since 2026-09-24, merge conflicts, no reviews. A flag cannot enable it in Electron 44–46. |

**Where the reports disagree, the newer, adversarially checked claim wins:** the `<webview>` crash with the debugger attached (#53819) is **not** shown fixed; the per-project profile "blocker" looks solvable (untested); the fallback is a live picture, not VS Code's frozen "pause" look; further native-layer work is frozen.

## 4. Recommendation and reasoning

| Phase | Work | Effort (estimate) | What you get | Why |
|---|---|---|---|---|
| **0 – this week** | Download six test builds (~4.4 GB). Tiny test app: menu over a live page, panel drag, per-project profile, screen reader, on all three OSes from this Mac (Windows and Linux in virtual machines). Post results on #54314 | 0.5 day; testing 3–5 days (can wait until January once downloaded) | Evidence that the long-term target works on every OS | Free now; after 2026-12-23 it needs our own build (3–6 days plus cloud cost) |
| **1 – next** | Select mode drawn inside the page (sealed script, only while Select is on; needs Electron 44.10+). All browser code behind `BrowserSurface`, today's view as first back end | 3–5 weeks plus 1.5–3 weeks, overlapping | Outline glued while scrolling; helper windows deleted; later switches become swaps | Pays off whichever way Phase 2 ends |
| **2 – in parallel** | `<webview>` proof of concept on a throwaway branch, measured against today's build | 1–2 weeks, hard cap | A measured answer: smooth or not | Only `<webview>` has shipped evidence of smoothness; three risks untested |
| **3a – if it passes** | Move the tab to `<webview>` behind a flag; delete stills, menu layers, helper windows, most key routing | 4–6 weeks, plus 1–2 cleanup | Menus over a live page; smooth drag and scale; ~15 workarounds down to ~3 | Fixes the root cause on stock Electron |
| **3b – if it fails** | Keep the native view; show a live video feed of the page under menus instead of a still | 1–2 weeks | No "frozen page" look | Cheapest visible fix |
| **Later** | Swap `<webview>`'s engine for Surface Embed | 4–8 weeks (estimate) | Support after Chromium drops the old engine | `BrowserSurface` makes it a swap |

**Phase 2 passes only if** (macOS first; Windows and Linux before shipping):

- A 5-second panel drag shows no gap between page and panel in any recorded frame, at 60 frames a second.
- A menu, toast and Select outline draw over a playing video with no still picture.
- Scaling 25–100 % never re-lays out the page.
- Click to picture ≤ 50 ms; CPU within +20 % of today.
- Japanese, Chinese and Polish typing work; VoiceOver and NVDA read the page.

**Stop rules:** stop if the per-project profile cannot attach, the main window cannot stay sandboxed (locked down), or closing a page with the debugger attached crashes in 50 tries – unless fixed within 2 days. Stop if typing or screen readers get worse than today. Stop at 2 weeks regardless, and go to 3b.

## 5. What we will not do and why

| Option | Why not |
|---|---|
| Fork Electron or Chromium | Weekly three-OS rebuilds to keep the 14-day security rule; even a funded fork (castlabs) falls behind |
| Second engine (CEF, WebView2, WKWebView) | Keeps the native-layer problem, adds an engine to patch |
| Streamed hidden Chrome | Too slow, CPU-heavy, broken drop-downs; sites flag it as automation |
| Off-screen rendering for the main tab | Takes away screen-reader access; input and GPU gaps |
| Iframe with security headers stripped | Breaks sign-in on most sites; weakens their protection |

## 6. Risks

| Risk | Mitigation |
|---|---|
| `<webview>` crash on close with debugger attached (#53819, fix unverified) | Phase 2 stop rule; test "detach first" |
| `<webview>` unworkable in our locked-down main window (unproven anywhere) | Stop rule; strict gate refusing pages Erfana did not create |
| Surface Embed late, or Electron reshapes or removes `<webview>` | `BrowserSurface` keeps today's view buildable; re-check #54314 in March 2027 |
| A page copies, covers or detects in-page Select marks | Keep trusted actions (send to agent, permissions, sign-in) outside the page |
| Two back ends add test load | Flag with a fixed end after one to two releases |

## 7. Decisions for you

1. **Download and test the Surface Embed builds this week?** Recommended: **yes** – free until 2026-12-23, costly after.
2. **Allow Select marks and one sealed Erfana script inside browser pages** (changes 025-FR-054 and 025-NFR-001)? Recommended: **yes, only while Select is on** – it alone fixes scroll lag.
3. **Fund Phase 1 and the Phase 2 proof of concept?** Recommended: **yes** – Phase 1 pays off either way; Phase 2 is throwaway.
4. **Freeze new native-layer workarounds until Phase 2 ends?** Recommended: **yes** – they would be deleted if it passes.
5. **Record "no fork, no second engine" as its own decision record?** Recommended: **yes** – today it is only implied in ADR 0011.
6. **If Phase 2 fails, use a live picture under menus?** Recommended: **yes** – better than a dimmed freeze, 1–2 weeks.
7. **Switch on `<webview>` in the main window behind a strict gate?** Recommended: **decide after Phase 2** – only if the sandbox tests pass.

## 8. Sources

- [Browser tab rendering alternatives](../browser-tab-rendering-alternatives/report.md) (2026-12-16)
- [How real Electron apps embed a live web page](../electron-apps-browser-embedding-survey/report.md) and its [challenge pass](../electron-apps-browser-embedding-survey/raw/challenge.md)
- [Should Erfana build its own embedded browser?](../own-embedded-browser-feasibility/report.md), its [challenge pass](../own-embedded-browser-feasibility/raw/challenge.md) and [Surface Embed on all three OSes](../own-embedded-browser-feasibility/raw/surface-embed-all-os.md)

All efforts are estimates; no smoothness claim is measured yet – Phase 2 exists to measure it.
