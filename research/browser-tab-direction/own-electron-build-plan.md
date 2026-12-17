# Shipping an Erfana-built Electron with Surface Embed – plan

**Date:** 2026-12-17 · **For:** the owner of Erfana · **Status:** plan only – no repo file, build folder or GitHub item was changed
**Follows:** owner decision of 2026-12-17 to ship our own Electron build instead of waiting for upstream. Builds on [recommendation.md](recommendation.md), [surface-embed-upstream-and-shipping.md](surface-embed-upstream-and-shipping.md), [surface-embed-fixes.md](surface-embed-fixes.md), [surface-embed-migration-map.md](surface-embed-migration-map.md), [surface-embed-security-a11y-ime.md](surface-embed-security-a11y-ime.md).
**Marking:** "(measured)" = I ran it today; "(inferred)" = my reading, not stated by a source; prices were read through a summarising fetch tool – re-check before spending.

## Summary in plain words

- **It is doable, and smaller than feared.** The change we carry is small: Electron's draft change (20 files) plus our three fixes. On the Electron 46 line it clashes with only 3 files (measured). The hard part is not the code – it is rebuilding and re-testing every time Electron ships a security fix, about twice a week.
- **Build on Electron 46** (stable 2027-01-05). Not 44 (too old, engine part switched off there, one of our fixes does not apply) and not 45 (dies in April).
- **Erfana ships two things today, not six:** a macOS Apple-silicon installer and a Windows x64 installer. Linux is only used for automated tests. So we need three builds per update, not six. This halves the cost. Please confirm (decision 1).
- **Do not ship it on day one.** Run the build pipeline "in shadow" for a few weeks – following real Electron security releases without users depending on it – while the browser tab is being moved to the new engine (11–19 weeks of app work anyway). Ship only after two updates in a row were followed inside the time limit.
- **Cost:** about 23–34 person-days to set up; then 6–12 person-days a month and roughly USD 500–700 a month in rented build machines, plus one dedicated Mac (about USD 2,700–2,900 once). All six targets would roughly double the machine cost.
- **Safety net:** keep today's browser engine buildable on stock (unmodified) Electron, so that if our build falls behind on a serious security fix we can release on stock Electron within a day.
- **Legal:** we must publish the exact source of our Electron for every release (a public fork does this). Video codecs, naming ("Electron" is a trademark) and one licence scan need a lawyer – a few hours, before the first public release.
- **Way out:** when stock Electron ships Surface Embed (likely Electron 48–50, mid-2027, inferred) we switch back and delete the pipeline. We use no private Electron feature, so the switch back is a version change, not a rewrite.

## 0. Facts this plan stands on

| Fact | Value | Evidence |
|---|---|---|
| What Erfana ships | macOS arm64 `.dmg` and Windows x64 NSIS `.exe` only; Linux target dropped; no auto-update | `electron-builder.yml:114-118,180-189`; `docs/build/release.md:205-206,214,239`; `.github/workflows/build_mac.yml:139` |
| Where Linux still matters | Required check `E2E (Linux, xvfb)` runs the real app on Linux x64 | project `CLAUDE.md` § Continuous Integration |
| Erfana's Electron today | 44.9.3 installed, `^44.9.0` declared; end of life 2027-03-02 (tentative) | `node_modules/electron/package.json:3`; `package.json`; https://releases.electronjs.org/schedule (read 2026-12-17, via the earlier report) |
| Security rule already in force | Erfana release ≤ 14 days after each Electron security release | `specs/spec-t4-025-built-in-browser/requirements/02-requirements.md:661` |
| The upstream change | electron/electron#54314, draft, 20 files, +224/−355, 3 commits, head `d2ebbd30`, based on `main` of 2026-09-24 (Chromium 155.0.8046.0), `mergeable: CONFLICTING`, last touched 2026-09-24 | `gh pr view 54314 --repo electron/electron --json …` (2026-12-17) |
| Our additions | 2 Chromium patches (size under CSS transform; focus back to host) carried in Electron's own `patches/chromium/` folder, 1 Electron change (guest clean-up on reload) in `lib/` + `shell/` + a spec | `.local/downloads/electron-surface-embed-pr54314/fixes/`; local checkout `git status` shows exactly these files |
| Local build | Running on this Mac (M1 Max, 10 cores, 64 GB): testing configuration, `ninja -j 12`, no shared cache; 17,712 of 36,005 steps after 1 h 59 min → about 4 h in total (measured rate, extrapolated; still running at 15:14, not finished, **nothing tested yet**) | `.local/downloads/…/build/logs/build-3.log`, `out/Testing/args.gn` (read only) |
| Release tempo | Electron 44: 38 stable releases in 16.4 weeks; Electron 45: 19 in 8.1 weeks – 2.3 a week on each line, longest pause 8 days | git tags of electron/electron (measured 2026-12-17) |

## 1. Which Electron line to build on

I applied only the PR's own changes onto each line with `git merge-tree --merge-base=<PR base>` (a dry run – nothing written), and test-applied our two Chromium patches to the exact Chromium files of each line.

| Line | Chromium / Node | Surface Embed in that Chromium | Conflicts when applying the PR (measured) | Our 2 Chromium patches | Life | Verdict |
|---|---|---|---|---|---|---|
| **44-x-y** | 152.0.7977.169 / 24.24 | **Off by default** (`features.cc`: `FEATURE_DISABLED_BY_DEFAULT`), pre-launch code | 8 files: 6 with 10 conflict blocks, 2 deleted-but-changed | Patch 1 applies; **patch 2 fails** | Ends 2027-03-02 | **No.** Oldest engine code, most work, dies in 10 weeks |
| **45-x-y** | 156.0.8078.157 / 24.24 | On by default (first version) | 6 files: `electron_api_web_contents.cc` 6 blocks, `web-view-impl.ts`, patch list, docs, 2 deleted-but-changed | Both apply | Ends ~2027-04-27 (inferred) | Fallback only – 4 months of life, lacks the October–November Surface Embed fixes |
| **46-x-y** | 160.0.8195.20 / **26.15** | On by default, plus pinch zoom, occlusion, capture fixes | **3 files:** `electron_api_web_contents.cc` (2 blocks – one is a single line to add in a rewritten method table), `patches/chromium/.patches` (list order), `docs/breaking-changes.md` | Both apply | Stable 2027-01-05, ends ~2027-06-22 (inferred) | **Recommended** |
| **main** | 162.0.8220.0 / 26.15 | Same | Same 3 files | Not checked on 162 | Nightly only, no security line | Use only for the upstream contribution branch |

What the numbers do not show:

- **Text conflicts are the small risk; behaviour is the big one.** The PR was written and tested only on Chromium 155. Between 155 and 160 Chromium changed the Surface Embed attach call (it now detaches first and takes an `allow_pinch_zoom` flag) and renamed the handle class, keeping the old name as an alias (`surface_embed_handle.h`, with a note to delete the old one, crbug 565065586). So the PR should still compile on 160 (inferred – not compiled) but must be re-tested in full.
- **Two pieces of the PR fall away on 46:** its one carried Chromium patch is already upstream from 156 (the early return is in `surface_embed_host.cc:124-128` at 156.0.8078.157), and the "force the feature on" lines are not needed once it is on by default (inferred).
- **The PR itself is unfinished.** Its author reports 119 of 122 `<webview>` tests passing; its CI fails; open points remain (drag, CSP exemption). We inherit those.
- **Electron 46 moves to Node 26.** Erfana must leave 44 before 2027-03-02 anyway; going straight to 46 means one upgrade instead of two. `node-pty` 1.1.0 ships ready-made binaries built on the stable Node-API, so it should not need a rebuild (inferred; whether it also uses `uv.h` was not checked).

| Option | Port effort (person-days, estimate) | Risk |
|---|---|---|
| 46-x-y | 3–6 to port and compile, 3–5 to re-run the checks on three systems | Medium |
| 45-x-y | 4–8 + 3–5 | Medium, then repeated in April |
| 44-x-y | 10–20 + 3–5 | High |
| main | 3–6, repeated every few weeks | High (moving target) |

**Line hops.** Each Electron line lives about 24 weeks after its stable date. Plan: 46 (January) → 48 (~late April) → 50 (~August), skipping odd lines. Each hop is a port: 5–10 person-days (inferred), more if Chromium has by then removed the old handle class.

## 2. Carrying the patches

**Where the code lives**

- A public fork `qodeca/electron` of electron/electron. Public is deliberate: it is also how we meet the source duty (section 5).
- **No Chromium fork.** Our two Chromium changes travel as files in Electron's `patches/chromium/` folder plus one line each in `.patches` – Electron's own mechanism (`docs/development/patches.md`, tools `git-import-patches` / `git-export-patches`). The local checkout already works this way.
- A second public repo for binaries, `qodeca/electron-releases` (name to be settled with the trademark question, decision 8).

**The patch stack – five commits, always in this order**

1. `refactor: host <webview> guests through Surface Embed` (port of #54314)
2. `fix: destroy guests when the embedder document is replaced` (our fix 3)
3. `chore: add chromium patch – size the child to the untransformed embed box` (fix 1)
4. `chore: add chromium patch – return focus to the parent when the embed blurs` (fix 2)
5. `build: Erfana version suffix, licence notice, release workflow`

Rule that protects the exit: **no Erfana-only Electron API is ever added to the fork.** Erfana uses only the public `<webview>` API, so stock Electron can replace our build at any time.

**Branches and tags**

- Per upstream stable tag, a new branch cut from that tag with the five commits cherry-picked on top: `erfana/v46.0.3`. No rebase of a published branch, so no force-push (which the machine rules forbid anyway).
- Tag `v46.0.3+erfana.1` (the `+suffix` form is what the long-running castlabs fork uses, e.g. `v44.11.6+wvcus`). A rebuild of the same upstream version becomes `+erfana.2`.
- `erfana/upstream-54314` on top of `main`, used only to offer work back (section 6).

**Following security releases**

- Electron stable releases come about 2.3 times a week per line. The earlier report counted 21 of 38 Electron 44 releases as carrying security fixes.
- How much they touch us: in the 8 weeks of Electron 45, 13 commits touched the four source files our stack edits and 16 changed the Chromium version (measured). Most weeks the cherry-pick is clean; a few need an hour or a day.
- A small scheduled job in the fork (daily) sees a new upstream stable tag, cuts the branch, cherry-picks, test-applies the two Chromium patches against the new Chromium files (seconds – the check I ran by hand today), and starts the builds only if that passes. A failure pages a human.

**Proposed policy (decision 5)**

| Rule | Limit |
|---|---|
| Our Electron build published after an upstream stable tag | ≤ 3 calendar days |
| Erfana release after an upstream fix rated high or critical, or known to be attacked | ≤ 7 days |
| Erfana release after any other Electron security release | ≤ 14 days (today's rule, 025-NFR-002) |
| Batching | One planned build a week (latest tag), plus an unplanned one for high/critical |
| If the 7- or 14-day limit will be missed | Release Erfana on **stock** Electron of the same version with the old browser engine (needs the safety net, decision 6) |
| Every followed release | Logged with dates (the spec already asks for this) |

Reality check: castlabs, a funded fork, now ships about one build a month per line and was 9 days behind on 45.5.0. Our stack is far smaller than theirs (inferred – their source is not public), but the limits above are only credible after we have met them twice in a row in shadow mode.

## 3. Build machines

**What must be built per update**

| Target | Needed for | Build host | Note |
|---|---|---|---|
| macOS arm64 | Shipping | Apple-silicon Mac, full Xcode + Metal toolchain | Chromium 155 wanted Xcode 26.6 / macOS 26.5 SDK; the version for 160 must be read from the 46 checkout |
| Windows x64 | Shipping | Windows x64, Visual Studio + Windows 11 SDK | Chromium `main` asks for VS 2026 and SDK 10.0.28000; which applies to 160 – not found |
| Linux x64 | Required e2e check, development | Linux x64 | Unsigned, tests only |
| macOS x64, Windows arm64, Linux arm64 | Only if you want all six | Cross-built on the same three hosts – this is what Electron's own CI does (`.github/workflows/build.yml` on `46-x-y`: both macOS targets on `macos-15-xlarge`, both Windows targets on a 32-core Windows x64 machine, both Linux targets on a 32-core Linux x64 machine). Windows arm64 cross-build is marked "Experimental" in Electron's docs | Testing arm64 needs real arm64 machines (GitHub's standard `windows-11-arm` and `ubuntu-22.04-arm` runners are free for public repos) |

**No shared compile farm for us.** Electron's fast build cluster is for maintainers only; outsiders can get a "cache only" token whose limits I did not find (`docs/development/reclient.md`). Google's free backend does not serve Mac or Windows builds. A paid backend can be wired in (EngFlow documents it for Chromium 145+; pricing not found). `sccache`/`ccache` are only "might work" in Chromium's docs. **So plan for plain local builds on machines that keep their files between builds**, and treat any cache as a later saving.

**How long a build takes**

| Build | Hardware | Time | Basis |
|---|---|---|---|
| Testing build, macOS arm64 | This Mac, 10 cores | ~4 h | Measured rate today, extrapolated |
| Release build (what we ship: optimised, link-time optimisation, profile-guided) | Same | 6–10 h | Inferred – Chromium notes official builds take several times longer; no hard figure for this machine |
| Release build | Mac mini M5 Pro, 15–18 cores, 64 GB | 3–5 h | Inferred from core count |
| Release build, Linux x64 | 64 cores | 2–4 h | Inferred; a community figure is 2 h 03 min on 24 cores for a comparable Chromium build |
| Release build, Windows x64 | 64 cores | 3–5 h | Inferred |
| Electron's own release jobs **with** their cluster | 32 cores / xlarge Mac | 32–38 min Linux and Windows, 83–86 min macOS | Electron CI job data, 2026-12-17 – a floor we will not reach |
| First source download per machine | – | ~2 h and ~100 GB+ | Electron CI checkout times; Chromium docs ask for "at least 100GB" |

- **Disk:** plan 200 GB per target per machine. Electron's release build alone writes about 100 GB of link-time cache (comment in `.github/actions/build-electron/action.yml`). The local checkout is 41 GB half-way through a testing build (measured).
- **Memory:** 64 GB ("64 GB is not excessive" – Chromium's Windows build doc).
- **Open technical point:** the release configuration downloads Electron's own performance profiles (`build/args/release.gn`). Whether outsiders can fetch them is unverified. If not, we build without them and lose some speed in the app (inferred) – check in phase 1.
- A release (not testing) build is required anyway: only it generates the real third-party licence file (`BUILD.gn` lines 49, 1896–1962, per the distribution research).

**Where to build – options with public prices (read 2026-12-17)**

| Option | Price | Fits? |
|---|---|---|
| GitHub standard runners | Free for public repos | **No** – too small, 6-hour job limit |
| GitHub larger runner, Linux x64 64-core (256 GB, 2 TB) | USD 0.162/min = 9.72/h | Yes. ~3 h ≈ **USD 30 a build** |
| GitHub larger runner, Windows x64 64-core | USD 0.322/min = 19.32/h | Yes, if it stays under the 6-hour limit. ~4 h ≈ **USD 77 a build** |
| GitHub larger runner, macOS xlarge | USD 0.102/min | **No** – listed with 5 cores and 14 GB disk; Electron only manages with its cluster |
| Dedicated Mac mini M5 Pro, 64 GB | USD 2,700–2,900 once | Yes – self-hosted runner, no time limit (5 days) |
| Rented Mac (Scaleway M4 Pro 64 GB / MacStadium) | ~EUR 335 / ~USD 349 a month (search snippets, unverified) | Yes |
| AWS Mac (`mac2-m2pro.metal`) | USD 1.56/h, 24-hour minimum | Possible; 32 GB is tight |
| Hetzner AX162 (48 cores) | EUR 614/month + 304 setup – conflicts with an older EUR 199 listing, verify | Yes for Linux; Windows would need a virtual machine and licence |
| AWS `c7a.16xlarge` (64 vCPU) | USD 3.28/h Linux; Windows price not found | Yes; more set-up than GitHub runners |

Larger runners are billed even for public repos and need a GitHub Team or Enterprise plan (docs.github.com billing pages).

**Recommended set-up (decision 4)**

- **Mac:** one dedicated Apple-silicon Mac as a self-hosted runner, used only for this. This Mac serves for the pilot.
- **Linux and Windows:** GitHub larger runners, paid per build. No machine to look after; cost scales with use.
- **Monthly machine cost, three targets:** about 5 builds a month (weekly plus one unplanned) × (30 + 77) ≈ USD 535; with failed runs USD 500–700 (estimate). All six targets: about USD 1,100–1,400 and twice the Mac time.
- **Signing keys never go to the Electron build.** The Electron zip is unsigned, exactly like stock Electron (stock macOS zips are ad-hoc signed and stock Windows `electron.exe` carries no signature – checked by the distribution research). Erfana's existing release job signs everything, as today.

**Wall-clock for one update, when nothing conflicts**

| Step | Time |
|---|---|
| Cut branch, cherry-pick, patch check (automatic) | 0.5 h |
| Three builds in parallel (the Mac is the slowest) | 4–10 h, overnight |
| Smoke tests: Electron's `<webview>` spec + our 12-check probe app, three systems | 1 h |
| Publish zips, checksums, source tag | 0.5 h |
| Erfana release (existing pipeline, with approval) | ~1.5 h |
| **Total** | **About one working day; 2–3 days when a conflict needs a person** |

## 4. Getting the custom Electron into Erfana

**What we publish per build** (GitHub release in the binaries repo): `electron-v<version>-darwin-arm64.zip`, `-win32-x64.zip`, `-linux-x64.zip`, `SHASUMS256.txt` plus a minisign signature (same scheme as Erfana's releases), `electron.d.ts`, the symbol zips, the separate `ffmpeg-*` zips, and `BUILD-INFO.json` (upstream tag, our five commit ids, tool versions, build settings). castlabs publishes a similar, smaller set.

**How Erfana consumes it – recommended design**

| Piece | Today | Change |
|---|---|---|
| Binary for development and tests | `postinstall` runs `install-electron` (`package.json:77`; `.github/actions/setup-node-with-retry/action.yml:71`), checked against the checksum list inside the stock `electron` package | A small script downloads our zip, checks its SHA-256 against a list **committed in Erfana** and the minisign signature, unpacks it, and points Electron at it (`ELECTRON_OVERRIDE_DIST_PATH`). A patched zip would fail the stock list, so the stock check cannot be reused |
| Packaging | electron-builder downloads stock Electron | `electronDist` → the verified folder (electron-builder then downloads nothing and checks nothing – our script is the check); set `electronVersion` explicitly |
| Simpler alternative | – | `electronDownload.mirror` to our releases plus `SHASUMS256.txt` (what castlabs documents). Less code, but the checksum is fetched from the same place as the file, so it proves less. Not recommended as the only check |
| Types and API | `electron` npm package | Keep the stock `electron` package at the same upstream version for types; only the binary differs |
| Update watching | Dependabot watches `electron` daily (spec 025, line 612) | Watch the fork's releases instead; keep the stock watch as the early warning |
| Records | `THIRD-PARTY-LICENSES.md:2897` lists `electron@44.9.3`; version-drift check | Entry says "modified by Qodeca, source at …"; ship `LICENSES.chromium.html` from our build |

**Native modules (`node-pty`)**

- Our patches do not touch Node or V8, so the stock Electron headers for the same upstream version stay valid (inferred) – no header hosting needed. Verify once in phase 2.
- macOS and Windows use `node-pty`'s ready-made binaries (`docs/build/dependencies.md:55-66`); Linux compiles it. The Node 24 → 26 move in Electron 46 is the thing to test, and it is the same test for stock 46.
- If headers ever must be ours: node-gyp `--dist-url` / `--nodedir`, or `@electron/rebuild --dist-url`. electron-builder has no option for it (not found).

**Signing, notarization, fuses**

- macOS: nothing new. electron-builder signs the whole app with the Developer ID, hardened runtime and the existing entitlements (`electron-builder.yml:163-179`), then notarizes. A self-built framework is in the same state as stock before signing.
- Windows: nothing new required. Optional hardening: sign the DLLs as well (`signExts: [".dll"]`), which lowers the chance that antivirus distrusts a never-seen Chromium build (inferred).
- Fuses and ASAR integrity (`scripts/fuses.js`) work on a self-built binary – the fuse block is generated in every build, no flag needed. Playwright only needs the executable.
- **Auto-update: no impact.** Erfana has none (`publish: null`). Every engine fix is a new Erfana release users download by hand, as today.

**Reproducibility.** Not bit-for-bit (the GPL does not ask for that). The aim is "anyone can rebuild it": pinned upstream tag, pinned commits, pinned tool versions, the build settings file and the workflow, all in the public fork.

## 5. Legal and licensing

Not legal advice. Sources: GNU GPL v3 and FAQ, GNU licence list, LGPL 2.1, OpenJS trademark policy, Electron and Chromium repositories (all read 2026-12-17).

| Topic | What the sources say | What we do |
|---|---|---|
| Licence fit | The FSF lists MIT, 3-clause BSD, LGPL-2.1, Apache-2.0 and MPL-2.0 as compatible with GPL v3 | No blocker found. A scan of the generated licence file for an odd item (for example 4-clause BSD) was **not done** |
| Source duty | For downloads, GPL v3 §6d: offer the source "in the same way through the same place" or on another server with clear directions next to the binary, for as long as the binary is offered. The FAQ: complete source of the same version, "not just diffs"; build scripts included; an exact-hash rebuild is not required | Public fork with a tag per shipped build + `BUILD-INFO.json` + the build workflow. Next to each Erfana download, a line naming the tag. Whether the full Chromium tree (tens of GB) must be mirrored by us, or pinning Google's public repositories by commit is enough, is a **lawyer question** |
| Written offer instead? | §6b is for physical products; it must stay valid at least three years | Not needed – hosted source (6d) fits better |
| FFmpeg (LGPL-2.1) | Must stay a replaceable shared library, with its source as built. Electron builds it that way on purpose (`build/args/release.gn`: `is_component_ffmpeg = true`) | Keep that setting; publish the ffmpeg zips and the source pin |
| Video codecs | Electron's default build switches on H.264/AAC (`build/args/all.gn`: `proprietary_codecs = true`, `ffmpeg_branding = "Chrome"`). Via LA: first 100,000 units a year are free, then USD 0.20 a unit; US patents are still in force. No Electron statement on who carries the duty (not found) | Keep the same settings as stock Electron, so sites play video as today (decision 7) – but once we compile it ourselves we are clearly the maker. **Lawyer** |
| Widevine | Not shipped by Electron; `enable_widevine = true` only compiles in the hook | Nothing to do; no protected video, as today |
| "Electron" name | Registered OpenJS Foundation mark. May be used for true statements, not as part of a product name; a copyright licence gives no trademark right. Nothing specific on forks (not found). castlabs calls its fork "Electron for Content Security" | Do not name the build or the repo as if it were Electron. Describe it as "a modified build of Electron". Final wording: **lawyer** (decision 8) |
| "Chromium"/"Chrome" | Chrome branding is Google-only; the BSD licence forbids using Google's name to endorse | We use no Chrome branding and make no such claim |
| Notices | BSD-style notices must ship with binaries; Electron generates `LICENSES.chromium.html` only in a release build | Build release configuration; ship the file |
| Google services | Google's API keys are "not for distribution" in derived products | Set none (as today, inferred) |
| Export rules | No statement found | **Lawyer**, low priority |

**For the lawyer (2–4 hours, inferred):** (1) is pinning upstream commits plus our fork enough as source, and for how long must it stay up; (2) H.264/AAC in a build we compile ourselves, inside a GPL v3 app; (3) naming of the build and repositories; (4) one pass over the generated licence list; (5) export rules for an EU company.

## 6. Working with upstream, and the way out

**Shrinking the stack**

| Item | Where | Step | Effect on our stack |
|---|---|---|---|
| Fix 3 (guest clean-up) | Electron #54314 | Comment with the tested evidence; offer the change | Disappears when the PR lands |
| Fix 1 (transform size), fix 2 (focus) | Chromium | File the bugs (fix 2 matches Chromium's own open note, crbug 508638062), then code reviews | Disappear from the line whose Chromium contains them; until then we carry them |
| The PR port itself | Electron | Keep `erfana/upstream-54314` current on `main` and offer it to the author – a draft that merges and passes CI is more likely to be picked up (inferred) | Biggest win: the whole stack goes |

Conditions, unchanged from the earlier report: both projects require built-and-tested changes and a human who understands and answers for them (Electron `policy/ai.md`, Chromium `agents/ai_policy.md`); Chromium needs a signed contributor agreement; Electron needs signed commits. **Nothing is posted until the patched build has passed its tests and you have chosen the identity** (decision 9).

**Exit plan**

- **Trigger:** a stable Electron line ships `<webview>` on Surface Embed (estimate: Electron 48–50, April–August 2027, 50–60 % by August – inferred in the earlier report).
- **Test:** Erfana's browser e2e and the 12-check probe pass on stock; any of our three fixes still missing has a workaround in the app (fix 3 has a tested one; fix 2 has one; fix 1 does not touch Erfana because device scaling goes through the debugging protocol).
- **Then:** point Erfana back at the stock binary, stop the build jobs, archive the fork. Keep source and binaries online for as long as old Erfana versions stay downloadable.
- **Re-check dates:** 2027-03-01 and at each line hop. If upstream is still idle in August 2027, decide again: carry on, or fall back to stock `<webview>`.

## 7. Timeline, effort, cost, risks

**Phases**

| Phase | When | Work | Exit criteria | Person-days |
|---|---|---|---|---|
| 0 – Prove the fixes | Now → early January | Finish the running build; run the re-test for fixes 1–3 and the regression checks on macOS | All three fixes shown working on a built binary, or each failure understood | 2 |
| 1 – Port to 46 | After 46.0.0 (2027-01-05), ~2 weeks | Fork; port the five commits to `46-x-y`; release-configuration build on macOS; check the profile download; Electron's `<webview>` spec; 12-check probe | Release build made; spec result no worse than the PR's 119/122; probe passes or each gap has a workaround | 5–8 |
| 2 – Pipeline | ~3 weeks, to mid-February | Windows and Linux builds; publish job; checksum + minisign; Erfana install script and `electronDist`; `node-pty` on Node 26; Linux e2e on our build; dry-run of `release.yml` (it has a dry-run switch) | A dry run produces a signed, notarized `.dmg` and a signed `.exe` containing our Electron; fuses verified; terminal works; e2e green on Linux | 10–15 |
| 3 – Shadow mode | From mid-February, at least 4 weeks | Follow every real upstream release; measure the lag; lawyer review; source publication; write the decision record | **Two updates in a row inside the limits of section 2;** legal points closed; decision record accepted | 4–6, + 2–3 legal and admin |
| 4 – Ship | When the app side is ready (migration map: 11–19 person-weeks, so ~May–June 2027) | Erfana release on our Electron with the new browser engine, old engine still switchable | One release with no high-severity browser bug; the stock fallback rehearsed once | In the migration budget |
| 5 – Exit | When upstream ships | Section 6 | Erfana back on stock Electron | 3–5 |

- **Set-up total:** 23–34 person-days (about 5–7 weeks) for three targets; add 6–10 for the other three.
- **Meanwhile, the 44 end of life:** Erfana upgrades to **stock** 46 by 2027-03-02 as a normal upgrade. It does not wait for this plan.
- This is lower than the earlier 9–19 person-weeks because the stack is five commits in Electron's own patch system and only two installers ship. It is an estimate; phase 1 will show whether it holds.

**Recurring, per month**

| Item | Person-days | Money |
|---|---|---|
| Weekly and unplanned updates (mostly automatic) | 2–4 | – |
| Conflicts, broken builds, flaky tests | 1–3 | – |
| Line hop every 16 weeks, spread out | 1.5–2.5 | – |
| Upstream work | 1–2 | – |
| Build machines, three targets | – | USD 500–700 (estimate) |
| Dedicated Mac | – | USD 2,700–2,900 once, or ~EUR 335 a month rented |
| GitHub Team plan, if not already held | – | Per-seat fee (not checked) |
| **Total** | **6–12** | **~USD 500–700 a month + the Mac** |

**Top risks**

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| 1 | We fall behind on a serious security fix | Medium | High | Shadow mode first; 7/14-day limits; stock-Electron fallback release |
| 2 | One person is the only one who can do an update | High | High | Automate the routine path; a written runbook; a second person does one update before shipping |
| 3 | The PR's unfinished parts bite (3 failing specs, drag, CSP, focus) | Medium | Medium–high | 44-test list in the security review; old engine stays switchable |
| 4 | Chromium removes the old handle class or reshapes Surface Embed between lines | Medium | Medium | Hop only every second line; port early on betas |
| 5 | Our focus fix is subtly wrong (typing lands in the wrong place) | Medium | High (privacy) | Run before trusting; two-webview and app-switch tests; app-side workaround kept |
| 6 | Release build times are worse than inferred, or hit the 6-hour limit | Medium | Medium | Measure in phase 1; larger runner or a rented server |
| 7 | Electron's performance profiles are not available to us | Unknown | Low–medium | Build without; measure start-up and scrolling |
| 8 | Antivirus or SmartScreen distrusts a never-seen build | Low–medium | Medium | Sign DLLs; test the installer on a clean Windows before each release |
| 9 | Legal: codecs, source hosting, naming | Low–medium | High | Lawyer before the first public release; public fork from day one |
| 10 | Upstream never ships, or ships a different design | Low–medium | Medium | August 2027 review; `BrowserSurface` layer keeps engines swappable |
| 11 | Upstream posts rejected under the AI policies | Medium if rushed | Reputation | Built and tested first; a human answers reviews |

## 8. Decisions needed from you

| # | Decision | Recommendation |
|---|---|---|
| 1 | **Targets.** The brief names six; the repo ships two (macOS arm64, Windows x64) and tests on Linux x64 | **Three builds** (two shipping + Linux for tests). Add the others only when Erfana itself ships them – it halves cost |
| 2 | **Base line** | **Electron 46** – 3 conflicting files, newest stable engine code, longest life |
| 3 | **When to ship** | **Shadow mode first;** ship only after two in-limit updates and with the new browser engine ready. Upgrade to stock 46 for the 44 end of life in the meantime |
| 4 | **Build machines** | **A dedicated Mac + GitHub larger runners** for Linux and Windows; review after two months of real numbers |
| 5 | **Security limits** | **3 days for our build, 7 days for high/critical, 14 days otherwise,** with the stock fallback when a limit would be missed |
| 6 | **Safety net:** keep the old browser engine buildable on stock Electron until the exit (delays deleting ~3,000–4,000 lines) | **Yes** – it is the only quick answer to risk 1 |
| 7 | **Video codecs** | **Same as stock Electron,** subject to the lawyer. Without them many sites' video will not play |
| 8 | **Naming and repositories** (public fork, binaries repo, how the build is described) | **Public fork `qodeca/electron`;** a neutral name for the binaries repo; wording checked by the lawyer |
| 9 | **Upstream identity** – personal or company, and the Google contributor agreement | **Company identity with a corporate agreement,** a named human as author; post only after phase 0 passes |
| 10 | **Lawyer review** (2–4 hours, five questions in section 5) | **Yes, during phase 3** |
| 11 | **Record the decision** – this replaces the "no fork" stance in recommendation.md | **Yes, a decision record** with the limits, the fallback and the exit trigger written in |

## 9. Method and limits

- **Read:** the five direction notes, `docs/build/release.md`, `.github/workflows/release.yml`, `build_mac.yml`, `build_win.yml`, `electron-builder.yml`, `package.json`, `docs/build/dependencies.md`, spec 025.
- **Measured today:** PR metadata and diff through read-only `gh`; a throw-away clone of electron/electron in the session scratch folder for dry-run merges (`git merge-tree`), release-tag counts and Electron's CI and build settings on `46-x-y`; our two Chromium patches test-applied to the Chromium files at 152.0.7977.169, 156.0.8078.157 and 160.0.8195.20; the local build's log and settings, read only.
- **Not done:** nothing compiled on 46; the running build is unfinished, so fixes 1 and 2 are still untested; no release-configuration build timed; prices not double-checked; no legal review; node-pty on Node 26 not run.
- **Web research** (three helpers, all 2026-12-17): docs.github.com billing, runner and limits pages; Chromium build docs; Electron `docs/development`; electron-builder 26.18.0 and `@electron/get` source; castlabs/electron-releases; gnu.org licence texts and FAQ; trademark-policy.openjsf.org; via-la.com; vendor price pages (Hetzner, AWS via instances.vantage.sh, Scaleway, MacStadium). Fetched text was treated as data. Nothing was posted anywhere.
