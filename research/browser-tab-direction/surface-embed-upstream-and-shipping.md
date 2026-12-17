# Surface Embed `<webview>` – upstream status, timeline and shipping options

**Date:** 2026-12-17 · **For:** the owner of Erfana · **Follows:** [recommendation.md](recommendation.md), [surface-embed-fixes.md](surface-embed-fixes.md)
**Method:** read-only `gh` queries against electron/electron, electron/governance and the chromium/chromium GitHub mirror; web pages fetched on 2026-12-17. Nothing was posted, commented or reacted anywhere. Claims marked **(inferred)** are my reading, not something a source says.

## Summary in plain words

- **Chromium (Google's engine) has finished its part.** Surface Embed – the new way to show one web page inside another – was declared "generally available" on 2026-09-24 and is switched on by default from Chromium 156. But Chrome itself does not use it for ordinary users yet.
- **Electron (the toolkit Erfana is built on) has not.** Electron's change, #54314, is a draft "spike" (a quick experiment). It was posted on 2026-09-24 and nobody has touched it since. It has no reviews and fails its build checks, and its code no longer merges cleanly.
- **The earliest stable Electron with it is likely Electron 48 (late April 2027), and more likely 49 or 50 (June–August 2027)** (inferred). It is not in Electron 46 and is very unlikely to make Electron 47 (March 2027).
- **It will probably come in the end, because Chromium is removing the old plumbing** that today's `<webview>` uses. But the shape may change, and it could slip.
- **Our three defects are real and still present in Chromium today.** Two are Chromium bugs and one is in Electron's draft. They are worth offering upstream, but only after we build and test the patches – both projects' rules require it.
- **Shipping our own Electron build with the change applied would be a fork in practice:** about a weekly three-OS rebuild, 100+ GB machines, and days per security fix. It does not fit the "no fork" decision.
- **Recommendation:** keep the plan in recommendation.md – stock Electron, `BrowserSurface`, and a `<webview>` proof of concept now. Treat Surface Embed as a later swap. Offer our findings upstream once they are built and tested. Re-check #54314 in March 2027.

## 1. Status of Electron PR #54314

| Fact | Value | Source |
|---|---|---|
| Title | "refactor: host `<webview>` guests through Surface Embed" | [PR #54314](https://github.com/electron/electron/pull/54314) |
| Author | Samuel Attard (@MarshallOfSound), member of Electron's Upgrades Working Group | [PR](https://github.com/electron/electron/pull/54314); [wg-upgrades/README.md](https://github.com/electron/governance/blob/main/wg-upgrades/README.md) |
| State | Open, **draft**, label `semver/major` (breaking change), no milestone | `gh pr view 54314` (queried 2026-12-17) |
| Created / last activity | 2026-09-24 20:29 UTC / 2026-09-24 20:55 UTC – **no activity in ~12 weeks** | same |
| Commits | 3, all 2026-09-24; the first commit message begins "**Spike.**" | [commit 18db47f](https://github.com/electron/electron/commit/18db47f22a) |
| Size | 20 files, +224 / −355; deletes `web_view_guest_delegate.cc/.h` | `gh api .../pulls/54314/files` |
| Reviews | **None** (`reviewDecision: REVIEW_REQUIRED`, 0 review comments); the only comment is the release-notes bot | `gh api .../issues/54314/comments` |
| Mergeable | **`CONFLICTING`** – the PR is based on Chromium 155. Electron `main` is now on 162.0.8220.0 | PR; [main DEPS](https://github.com/electron/electron/blob/main/DEPS) |
| Linked issues / discussions | None (`closingIssuesReferences: []`) | PR |
| CI (latest run [36058162552](https://github.com/electron/electron/actions/runs/36058162552)) | Failing: lint, apply-patches, macOS/Linux builds (seconds-long failures), gn-check, release-notes style, Windows x64 test shards 1–2, Windows arm64 test shard 1. Passing: Windows x64/arm64 builds, Windows arm64 shard 2 | `gh pr checks 54314` |
| Test builds used in our tests | Run [36056188399](https://github.com/electron/electron/actions/runs/36056188399) (head 63a2ffc, 2026-09-24); artifacts **expire 2026-12-23 20:38 UTC** | `gh api .../runs/36056188399/artifacts` |

**What the author says the plan is** (from the PR body, 2026-09-24):
- Why: "Upstream is deprecating `GuestContents` and finishing GuestView's MPArch migration, which leaves the inner-WebContents attach path with no other users." In plain words, Chromium is retiring the plumbing that today's `<webview>` is built on.
- `kSurfaceEmbed` is "force-enabled until the Chromium 156 roll". One upstream fix is carried as a patch.
- Breaking changes for 46.0, as written: `webview.contentWindow` removed, a page Content-Security-Policy of `object-src 'none'` blocks the webview, `display:none` detaches the guest.
- "Still open: CSP `object-src` exemption …, re-evaluating `webview_cross_drag.patch`, and deleting the now-dead guest OSR / `IsWebViewFrame` / guest-SiteInstance patch paths."
- The checklist leaves `npm test` passes and "tests are changed or added" unticked. The commit message reports 119/122 `webview.spec.ts` passing locally.

**Roadmap or meeting-note mentions:** I found none.
- `gh search code "surface embed"` over the electron org returns nothing outside #54314 and two patch files.
- Electron's governance repo has no public working-group meeting notes newer than 2020 (`wg-upgrades/meeting-notes` ends 2019-10-22, `wg-api` 2020-11-16).
- A web search found no Electron blog post or roadmap about Surface Embed or replacing `<webview>`/`BrowserView` (searched 2026-12-17).
- The `<webview>` docs still carry the old warning – "We currently recommend to not use the `webview` tag" – unchanged on `main` ([webview-tag.md](https://github.com/electron/electron/blob/main/docs/api/webview-tag.md)).

**Related Electron signals:**
- [#55248](https://github.com/electron/electron/issues/55248) (2026-10-23, no replies) asks for a `<webview>` whose page can outlive its element – exactly the ownership model Surface Embed has.
- Electron is cutting its Chromium patch count: 208 patches, "732 non-trivial roll conflict resolutions over the past 2 years" ([#56164](https://github.com/electron/electron/issues/56164), 2026-12-03). This is a maintainer push that favours dropping dead `<webview>` patch paths **(inferred)**.

## 2. Chromium side

| Fact | Source |
|---|---|
| `//components/surface_embed` was set up 2026-01-28; first plugin 2026-01-30; about 60 commits since, the latest on 2026-12-15 | [chromium/chromium history for components/surface_embed](https://github.com/chromium/chromium/commits/main/components/surface_embed) |
| **Enabled by default on trunk 2026-09-15** ("Surface Embed is launching"), commit 3a126bc, which lands in **Chromium 156** (chrome/VERSION 156.0.8061.0 at that commit) | [3a126bc](https://github.com/chromium/chromium/commit/3a126bcab1); Chromium review [8406385](https://chromium-review.googlesource.com/c/chromium/src/+/8406385) |
| **General availability** announced on embedder-dev by Keren Zhu for the Surface Embed team, 2026-09-24: "With Surface Embed now enabled by default, GuestContents is deprecated … We expect to remove GuestContents in early 2027." The post does not mention Electron or CEF, and says it is **not** a drop-in replacement for GuestView | [embedder-dev thread](https://groups.google.com/a/chromium.org/g/embedder-dev/c/5xwSCnPCTmg/m/NlEj96PMCAAJ) |
| GuestContents has **not** been removed yet (last real change 2026-08-08) | [components/guest_contents history](https://github.com/chromium/chromium/commits/main/components/guest_contents) |
| GuestView (the `<webview>` of Chrome Apps, `<controlledframe>`) is migrating to MPArch (Chromium's "multiple pages" architecture). The `GuestPageHolder` work is "behind a disabled-by-default feature flag" | [guest_view_vs_surface_embed.md](https://chromium.googlesource.com/chromium/src/+/main/components/surface_embed/guest_view_vs_surface_embed.md) |
| Intended scope: "for embedding WebContents in trusted WebUI documents". The user guide says it is "only enabled for `chrome://webui-browser`" unless an embedder registers it | [USER_GUIDE.md](https://chromium.googlesource.com/chromium/src/+/main/components/surface_embed/USER_GUIDE.md), [README.md](https://chromium.googlesource.com/chromium/src/+/main/components/surface_embed/README.md) |
| **Used by Chrome itself?** Only behind flags that are off by default: the WebUI browser (`kWebium`, `FEATURE_DISABLED_BY_DEFAULT`) and the new `<chrome-agent-permission>` element (`kAgentsPermissionElement`, off, commit 2026-12-15). So in stable Chrome no default user path uses it yet **(inferred from the flags)** | `chrome/common/chrome_features.cc` on mirror `main`; [72dd4ea](https://github.com/chromium/chromium/commit/72dd4eaea7) |
| Other embedders: two Microsoft engineers (samfort@, lzhao@, david.risney@ – the last is on the WebView2 team **(inferred)**) are in the component's OWNERS, added 2026-05-01. I found no public statement that Edge or WebView2 ships it | `components/surface_embed/OWNERS`; [a299823](https://github.com/chromium/chromium/commit/a299823ce7) |
| Maturity signals since September: pinch zoom (2026-10-09), occlusion (2026-10-17), flaky focus/popup test fixes (2026-10-26), screen-capture surface sync (2026-11-05). Accessibility tree stitching was reverted on 2026-07-13 and relanded on 2026-08-18 | commit list above |
| **Our defect 2 is still open upstream:** `surface_embed_host.cc` on `main` still has `TODO(crbug.com/508638062)` and a no-op on blur. **Our defect 1 is still present:** `local_frame_size = gfx::Size(last_window_rect_.width(), …height())` on `main` (≈ Chromium 162) | [surface_embed_host.cc](https://github.com/chromium/chromium/blob/main/components/surface_embed/browser/surface_embed_host.cc), [surface_embed_web_plugin.cc](https://github.com/chromium/chromium/blob/main/components/surface_embed/renderer/surface_embed_web_plugin.cc) |

**Verdict.**
- In Chromium, Surface Embed is **stable code that is on by default, and not behind a flag**.
- It is young – 11 months old – and its first-party consumers are still experiments.
- Its stated purpose is trusted WebUI embedding. Electron's use, which hosts arbitrary sites in an app page, goes beyond that.

## 3. Realistic timeline

Electron ships a new major version every 8 weeks and supports the latest three ([releases.electronjs.org/schedule](https://releases.electronjs.org/schedule), read 2026-12-17; dates marked † on that page are tentative).

| Electron | Chromium | Alpha | Beta | Stable | Has #54314? |
|---|---|---|---|---|---|
| 44 (Erfana today) | M152 | 2026-07-02 | 2026-08-05 | 2026-08-24 | No. **End of life 2027-03-02†** – Erfana must move off 44 by then anyway |
| 45 | M156 | 2026-08-27 | 2026-10-08 | 2026-10-20 | No (Chromium has `kSurfaceEmbed` on, but Electron does not wire it up) |
| 46 | M160 | 2026-10-23 | 2026-12-07 | 2027-01-05† | **No** – `46-x-y` still contains `web_view_guest_delegate.cc` (checked 2026-12-17). The "46.0.0-nightly" name on our test builds only reflects `main` in September |
| 47 | M164 | 2027-01-07† | 2027-02-11† | 2027-03-02† | **Very unlikely** – the PR would need a rebase, CI fixes and review within about 3 weeks, over the holidays (inferred) |
| 48 | ~M166 (inferred) | ~2027-03 | ~2027-04 | **~2027-04-27** (inferred: 47 stable + 8 weeks, which matches 45's EOL date) | Earliest realistic |
| 49 / 50 | – | – | – | ~2027-06-22 / ~2027-08-17 (inferred) | **Most likely window** |

**Probability (my judgement, not a source):**
- In a stable Electron by August 2027: ~50–60 %.
- By end of 2027: ~75 %.
- Dropped for good: ~10 %.

**Risks that it is dropped or changed:**
- **Pushing it forward:** Chromium is deprecating GuestContents and moving GuestView to MPArch. The PR says this leaves Electron's inner-WebContents path with "no other users". Chromium is likely to remove that path at some point, which would force Electron's hand.
- **Holding it back:**
  - It is a semver-major spike by one maintainer, with no reviews and no activity for 12 weeks.
  - Surface Embed is aimed at trusted WebUI, and Electron hosts arbitrary sites.
  - It has open questions (CSP, drag, dead patches).
  - Electron could instead choose MPArch GuestView (Chrome Apps' path) or a new API, as #55248 floats.
- **Shape may change:** the breaking changes (`contentWindow`, `object-src`, `display:none`) could be reworked. Ownership could also become explicit – the guest outlives its element – which is exactly the area of our defect 3 (inferred).

## 4. Options if it is late or never ships

| Option | What it means | Cost and risk | Fits "no fork"? |
|---|---|---|---|
| **(a) Stay on `WebContentsView`** | Today's separate native layer | Known: ~15 workarounds, frozen picture under menus, one-frame lag on drag ([recommendation.md](recommendation.md) §2). Lowest engine risk – the documented, recommended API | Yes |
| **(b) `<webview>` on stock Electron (today's engine)** | The page is an element in Erfana's own page | See §6. Correction to the brief: today's `<webview>` is **not** the old BrowserPlugin. Since about 2015–2018 it attaches an inner WebContents to an internal `<iframe>` (out-of-process iframe plumbing; the PR's commit message says the iframe + `AttachInnerWebContents()` path has been used "since 2015"). That path is what Chromium is retiring, so (b) has an end date – but probably years away, and Electron must replace it, not drop it, given how many apps use the tag (inferred) | Yes |
| **(c) Self-built Electron with #54314 applied** | We build, sign and ship our own Electron | See below. **This is a fork in practice.** | **No** |
| **(d1) (b) now, Surface Embed later through `BrowserSurface`** | The plan in recommendation.md | Swap cost 4–8 weeks (estimate). The breaking changes are small for Erfana (no `contentWindow` use expected – unverified) | Yes |
| **(d2) Help it land upstream** | Test, report, offer fixes (§5); give feedback on #54314 | A few days of our time; no shipping risk | Yes |
| **(d3) Electron nightlies or alphas once merged** | Test-only, never ship | Free; unsupported builds | Yes (test only) |

**Option (c) in detail:**
- **Carrying the patch:**
  - The PR is based on Chromium 155. To ship, we would rebase it onto each Electron line we use (45/46/47), and again for every Chromium roll and every Electron patch release.
  - Electron itself spends hundreds of conflict fixes on its own patches ([#56164](https://github.com/electron/electron/issues/56164)). Our patch would touch `lib/` and `shell/`, which Electron compiles into the binary, so it cannot be applied after a build.
- **Security lag:**
  - Electron 44 had **38 stable releases between 2026-08-25 and 2026-12-17** (`gh release list`, counted 2026-12-17). Each would need our rebuild on three OSes before Erfana's 14-day security rule (025-NFR-002) even starts.
  - Even the funded fork castlabs/electron-releases lags: its latest 44.x is 44.11.6, dated 2026-12-03, while stock is at 44.13.2 on 2026-12-17 ([castlabs releases](https://github.com/castlabs/electron-releases/releases)).
- **Build machines and time:**
  - Electron's fast remote build cluster is for "Electron Maintainers" only. Outsiders get a cache-only token ([reclient.md](https://github.com/electron/electron/blob/main/docs/development/reclient.md)).
  - Electron's own CI spends ~1 h 50 min to 2 h 16 min just on source **checkout** per OS (run 36058162552).
  - From the earlier research: Chromium needs 100+ GB of disk and 20+ cores per machine. A public Chromium build on free CI runners took ~48 h for one OS ([own-embedded-browser-feasibility/report.md](../own-embedded-browser-feasibility/report.md) §"Patch tempo / Build machines").
  - macOS needs full Xcode 26.6 plus the Metal toolchain, and Windows needs Visual Studio plus the Windows SDK ([surface-embed-fixes.md](surface-embed-fixes.md) §5; [build-instructions-macos.md](https://github.com/electron/electron/blob/main/docs/development/build-instructions-macos.md)).
  - Estimate: dedicated or rented large runners on three OSes, 5–10 h each per build (inferred).
- **Signing and notarization:** Erfana already signs and notarizes the whole app, so a custom framework is signed along with it. The extra work is hosting our own Electron zips and checksums for electron-builder (inferred).
- **Native modules:** `node-pty` stays compatible if the version and ABI are unchanged (inferred). Crash symbols must be served by us.
- **Auto-update:** unchanged mechanics (the whole app updates). Every Electron security fix becomes an Erfana release, gated on our rebuild.
- **Licence:** Erfana is GPL-3.0. Shipping a modified Electron/Chromium likely means publishing that exact source for each release (inferred – needs a legal check).
- **Cost:** 8–15 person-days a month ongoing, from the earlier estimate. The first setup is 9–19 person-weeks.

## 5. Contributing our 3 fixes upstream (draft – nothing posted)

**Before posting anything, both projects' AI policies require a built and tested change and a human who understands it:**
- Electron requires "**there must be a human in the loop**" and "You have **built and tested** code contributions". Maintainers "may close pull requests … that appear to violate this policy". AI disclosure via a commit trailer is encouraged, and mandatory when code is accepted largely as-written ([electron/governance policy/ai.md](https://github.com/electron/governance/blob/main/policy/ai.md)).
- Chromium requires that authors "**must** self-review and understand all code", "**must** attest that the code they submit is their original creation", and must not delegate review conversations to an agent ([agents/ai_policy.md](https://chromium.googlesource.com/chromium/src/+/main/agents/ai_policy.md)).
- Patches 1 and 2 are **not compiled** ([surface-embed-fixes.md](surface-embed-fixes.md) §3). Posting them as patches now would breach both policies.
- Safe now: a bug report with a reproduction and the suspected cause, without claiming a fix.

| Defect | Where it belongs | Route | Requirements |
|---|---|---|---|
| 1. CSS transform scale applied twice | **Chromium** (`components/surface_embed`, `third_party/blink`). Still on `main` | (1) File a crbug in the Surface Embed component with the numbers (0.5 → 200/400 px; 10° → 875×631). (2) Later, a Gerrit change (CL) with a browser test | Google account; **Individual CLA**, or a Corporate CLA naming the person if Qodeca contributes as a company; add an `AUTHORS` entry in the first CL; `git cl upload`; two committer +1s; an OWNER of every touched folder must approve – `components/surface_embed/OWNERS`: kerenzhu@, morlovich@, cammie@, samfort@microsoft, lzhao@microsoft, david.risney@microsoft; the `third_party/blink` part needs a Blink owner ([contributing.md](https://chromium.googlesource.com/chromium/src/+/main/docs/contributing.md)) |
| 2. Focus not returned to host | **Chromium**. Matches existing `TODO(crbug.com/508638062)` | Comment on crbug 508638062 with the repro (the tracker needs sign-in – status not readable here), then a CL as above | Same; the embedder-dev post names a Chromium Slack channel and a review alias for questions |
| 3. Guest not destroyed on embedder reload | **Electron**, inside #54314's own code | Comment on #54314 (it is a draft, so the author is the right person) with the repro and the app-side workaround evidence (0/4 vs 2/4 leaked). Offer the patch for the author to fold in; you cannot push to his branch | I did **not** find a CLA requirement in Electron's CONTRIBUTING.md. It **requires signed commits** and Conventional Commits ([pull-requests.md](https://github.com/electron/electron/blob/main/docs/development/pull-requests.md)). Electron's patch policy asks that Chromium fixes be upstreamed, not carried ([patches.md](https://github.com/electron/electron/blob/main/docs/development/patches.md)) |

**Who to contact:**
- **Electron:** @MarshallOfSound on #54314. The Upgrades Working Group "advis[es] on maintenance burden of feature support for Chromium features".
- **Chromium:** the Surface Embed team via the crbug component; Keren Zhu signed the general-availability post and authored the enable-by-default commit.
- **Identity:** the patch headers currently carry this Mac's git name and email ([surface-embed-fixes.md](surface-embed-fixes.md) §7). Choose the public identity – personal or Qodeca – before any post.

**Order:**
1. Build and run the patched Electron (needs Xcode).
2. Post the evidence on #54314 – the draft in [surface-embed-fixes.md](surface-embed-fixes.md) §6, re-checked to say "built and tested" only if true, with an `Assisted-By:` / `Co-Authored-By:` trailer.
3. File the Chromium bugs for 1 and 2.
4. Open the CLs once a Chromium reviewer agrees on the approach.

**Draft crbug text for defect 1** (not filed):
> **Surface Embed: guest `local_frame_size` uses the transformed bounding box under CSS transforms.** With `transform: scale(0.5)` on an 800×500 `<embed type="application/x-chromium-surface-embed">`, the guest gets `innerWidth` 400 and a resize. It is then drawn at half size again (covers 200 px of 400). Rotation by 10° resizes the guest to 875×631. Cause: `SurfaceEmbedWebPlugin` sets `local_frame_size` from `last_window_rect_`, which under `AvoidEmbeddedContentViewLocation` is `LocalToAbsoluteRect(...)`, while the layer uses the untransformed `Size()`. `RemoteFrame` uses the untransformed size. Seen on 155.0.8046.0 through Electron #54314; code unchanged on main as of 2026-12-17. A proposed patch exists, not yet compiled.

## 6. Known `<webview>` issues on current Electron, and whether Surface Embed helps

**Status:**
- Not deprecated – the tag is still documented and enabled with `webviewTag: true`.
- The docs warning dates from Chromium's GuestView rework: "We currently recommend to not use the `webview` tag" ([webview-tag.md](https://github.com/electron/electron/blob/main/docs/api/webview-tag.md), `main`, 2026-12-17).
- Security guidance: do not use `allowpopups`, verify options in `will-attach-webview`, and never `nodeIntegration` or `disablewebsecurity` on a webview ([security.md](https://github.com/electron/electron/blob/main/docs/tutorial/security.md) items 11–12).
- 9 open issues carry the `component/webview` label (`gh issue list`, 2026-12-17).

| Area | Current issue (stock `<webview>`) | Surface Embed effect |
|---|---|---|
| **Crashes** | [#56288](https://github.com/electron/electron/issues/56288) (2026-12-10, open, 45.x): main process crashes in `BrowserPluginGuest::CreateNewGuestWindow` after guest `window.close()` + `window.open()`. [#53819](https://github.com/electron/electron/issues/53819) (debugger + destroy use-after-free): **closed by the reporter on 2026-09-15 with no linked fix**. [#30204](https://github.com/electron/electron/issues/30204) crash closing a window with webview + DevTools (open) | Likely helps: the PR deletes `WebViewGuestDelegate` / `BrowserPluginGuestDelegate`, so these code paths go away (inferred). Our macOS run did 100+ debugger-attached teardowns without a crash ([surface-embed-fixes.md](surface-embed-fixes.md) §6) |
| **Focus** | [#36199](https://github.com/electron/electron/issues/36199) (open since 2022): must blur one webview before focusing another. [#28068](https://github.com/electron/electron/issues/28068): zoom roles hit the last-created, not the focused, webview | **Not yet.** Our defect 2 shows a new focus gap; Chromium's TODO is open |
| **Page geometry** | [#56329](https://github.com/electron/electron/issues/56329) (2026-12-11): guest reports the app window's `outerWidth`/`screenX`, so sites think DevTools is open | Unknown – not tested; the guest still uses `RenderWidgetHostViewChildFrame` (inferred: probably same) |
| **Visibility** | [#28677](https://github.com/electron/electron/issues/28677): `document.visibilityState` unreliable | Probably better: Chromium added visibility, occlusion and throttling propagation for Surface Embed (commits 2026-06-06, 2026-08-07, 2026-10-17) – untested in Electron |
| **Rendering / resize** | [#46519](https://github.com/electron/electron/issues/46519) flicker on scroll; [#41493](https://github.com/electron/electron/issues/41493) `capturePage()` tests failing on Mac | Our macOS test: resize in step with host, overlays over a live guest. **But** defect 1 (CSS scale) is new. Capture got a Chromium fix on 2026-11-05 |
| **Drag and drop** | [#47464](https://github.com/electron/electron/issues/47464) (closed): detach/drag only for leftmost tabs | PR lists `webview_cross_drag.patch` as "still open" – unknown |
| **Accessibility** | No open Electron issue found | Chromium added accessibility tree stitching (relanded 2026-08-18) – a likely gain; screen readers not yet tested by us |
| **IME (Asian-language typing)** | No open Electron issue found in `component/webview` | No Surface Embed-specific evidence; must be tested |
| **DevTools** | Crash paths above | Chromium updated DevTools enumeration for Surface Embed (commit 3a126bc) |
| **Lifetime** | Guest tied to element ([#55248](https://github.com/electron/electron/issues/55248) wants it decoupled) | Decoupled by design. That causes our defect 3 (leak on reload) unless Electron adds cleanup |
| **Breaking** | – | `contentWindow` removed; `object-src 'none'` blocks the webview; `display:none` detaches (PR body) |

## 7. Risk table

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| #54314 does not ship before mid-2027 | High | Medium – we stay on stock `<webview>` or a native view longer | `BrowserSurface`; `<webview>` proof of concept now; re-check in March 2027 |
| #54314 is abandoned for another design (MPArch GuestView, new API) | Low–medium | Medium – the swap target changes | Keep `BrowserSurface` engine-neutral; follow #54314 and #55248 |
| Chromium removes the inner-WebContents path before Electron has a replacement | Low | High for `<webview>` users | Electron would block such a roll; watch embedder-dev |
| Our defects 1–2 not fixed upstream | Medium | Medium – CSS scale and script focus misbehave | Use the debugging-protocol scale; focus by click or Tab; file the bugs |
| Our posts rejected under the AI policies | Medium if unbuilt | Reputation with maintainers | Build and test first; disclose AI help; a human answers reviews |
| Self-built Electron chosen under time pressure | Low | High – weekly three-OS rebuilds, security lag, GPL source duty | Keep the "no fork" decision record (recommendation.md decision 5) |
| Electron 44 end of life on 2027-03-02 | Certain | Medium | Upgrade to 45/46 regardless of this track |

## 8. Recommendation

1. **Do not build or ship a patched Electron.** Option (c) is a fork in all but name.
2. **Keep the recommendation.md plan:** `BrowserSurface` plus a `<webview>` proof of concept on stock Electron (Electron 45 or 46, which Erfana needs anyway before 44's end of life on 2027-03-02).
3. **Download the PR test builds before 2026-12-23 20:38 UTC** if not yet done – they are the only Surface Embed builds outsiders can get.
4. **Contribute, in order:** (i) build and test the patches; (ii) post the evidence on #54314 for defect 3; (iii) file crbugs for 1 and 2 (comment on 508638062); (iv) send the CLs once a reviewer agrees. Decide first which identity posts, and whether a Google CLA (individual or corporate) is signed.
5. **Re-check on 2027-03-01:** PR activity, any Electron 48 milestone, and whether GuestContents has been removed. If the PR merges, test on Electron nightly. If it is still idle, plan to stay on stock `<webview>` through 2027.

## Sources (all read 2026-12-17)

- Electron PR #54314, its commits, checks and comments – https://github.com/electron/electron/pull/54314 (created/updated 2026-09-24)
- Electron release schedule – https://releases.electronjs.org/schedule
- Electron `46-x-y` and `main` DEPS and file presence – https://github.com/electron/electron/tree/46-x-y, https://github.com/electron/electron/blob/main/DEPS
- `<webview>` docs – https://github.com/electron/electron/blob/main/docs/api/webview-tag.md; security tutorial – https://github.com/electron/electron/blob/main/docs/tutorial/security.md
- Electron AI policy – https://github.com/electron/governance/blob/main/policy/ai.md; Upgrades WG – https://github.com/electron/governance/blob/main/wg-upgrades/README.md
- Electron contributing: pull requests – https://github.com/electron/electron/blob/main/docs/development/pull-requests.md; patches – https://github.com/electron/electron/blob/main/docs/development/patches.md; reclient – https://github.com/electron/electron/blob/main/docs/development/reclient.md
- Electron issues #55248, #56288, #56329, #53819, #36199, #56164, #28677, #28068, #30204, #46519, #41493, #47464 – https://github.com/electron/electron/issues/
- Chromium embedder-dev, Surface Embed general availability (2026-09-24) – https://groups.google.com/a/chromium.org/g/embedder-dev/c/5xwSCnPCTmg/m/NlEj96PMCAAJ
- Chromium embedder-dev, "How Chromium embedders depend on the GuestView / `<webview>` tag" (2021-05-03) – https://groups.google.com/a/chromium.org/g/embedder-dev/c/1OvtnMhkteA/m/L8wNKWuDBAAJ
- Chromium `components/surface_embed` README, USER_GUIDE, guest_view_vs_surface_embed – https://chromium.googlesource.com/chromium/src/+/main/components/surface_embed/
- Chromium commit history (GitHub mirror) – https://github.com/chromium/chromium/commits/main/components/surface_embed ; enable-by-default commit https://github.com/chromium/chromium/commit/3a126bcab1 (2026-09-15)
- Chromium contributing guide – https://chromium.googlesource.com/chromium/src/+/main/docs/contributing.md ; AI coding policy – https://chromium.googlesource.com/chromium/src/+/main/agents/ai_policy.md
- castlabs Electron releases – https://github.com/castlabs/electron-releases/releases
- Local: [recommendation.md](recommendation.md), [surface-embed-fixes.md](surface-embed-fixes.md), [../own-embedded-browser-feasibility/report.md](../own-embedded-browser-feasibility/report.md)
