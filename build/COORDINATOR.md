# Coordinating the three platform builds

The coordinator (the main-Mac session) owns every platform build. Agents on the other machines only execute their prompt in [`agent-prompts/`](agent-prompts) and report. The owner is asked only for admin installs, licences, the signing key, and promoting a release.

## 1. Hand out a build

1. Push any change to `series/`, `tools/` or `build/` to `main` first – the agents build the pushed commit and the release tag points at it.
2. Pick `REF` and `REV` (BUILD.md, "Names"). Same pair for all three machines.
3. Send each machine its prompt – `agent-prompts/macos-arm64.md`, `windows-x64.md`, `linux-x64.md` – with the two parameter lines edited. The owner pastes it into a fresh Claude Code session there.
4. The macOS arm64 build can run on the main Mac with `build/build-macos.sh` directly, under the same reporting rules.

## 2. Collect the reports

Each agent prints a `=== ERFANA-ELECTRON BUILD REPORT ===` block, sends it with `SendMessage` to this session (named "restart the app when they're done") when it can, and always pushes it as `build/reports/<platform>-<tag>.md` on branch `reports/<platform>-<tag>`:

```bash
git fetch origin 'refs/heads/reports/*:refs/remotes/origin/reports/*'
git show origin/reports/linux-x64-v46.0.0-beta.5-erfana.1:build/reports/linux-x64-v46.0.0-beta.5-erfana.1.md
```

| STATUS | Coordinator action |
|---|---|
| `OK` | Verify (section 3) |
| `FAILED-TESTS` | Read the failing tests. Known/explained → hand out a re-run with `--from test` and `ALLOW_TEST_FAILURES=1` (section 4), list them in the release notes. Unexplained → treat as BLOCKED |
| `BLOCKED` | Read `ERROR` and `QUESTIONS`. Admin/licence/key → ask the owner. Series does not apply → fix it per UPDATE.md on this Mac, push, re-run. Anything else → diagnose from the log tail, re-run with the fix |

Merge the report branches into `main` (or keep them as branches) once the release is promoted; never let an agent push to `main`.

## 3. Verify a platform result

Do this from the main Mac for each platform before promoting – it does not trust the agent's own check:

```bash
TAG=v46.0.0-beta.5-erfana.1; P=linux-x64    # darwin-arm64 | win32-x64 | linux-x64 in file names
mkdir -p ~/erfana-verify/$TAG && cd ~/erfana-verify/$TAG
gh release view "$TAG" -R qodeca/erfana-electron --json isPrerelease,assets -q '.isPrerelease, (.assets[] | "\(.size)\t\(.name)")'
gh release download "$TAG" -R qodeca/erfana-electron -p 'SHASUMS256.txt*' -p "*-$P*" --clobber
minisign -V -p <repo>/build/minisign.pub -m SHASUMS256.txt           # signature over the checksum list
grep -E -- "-$P\.(zip|json)$" SHASUMS256.txt | shasum -a 256 -c -   # every file of that platform
```

Pass when: the signature verifies; every platform file is in `SHASUMS256.txt` and its sha256 matches; the sizes match the report's FILES lines; `BUILD-INFO-<platform>.json` shows the expected `electron_version`, `chromium_version` and a `series_repo_commit` that is on `main`; the release is still a pre-release; no other platform's lines in `SHASUMS256.txt` were lost (compare with the earlier reports).

**Smoke-run on the platform** – send the reporting agent this short task (it already knows the safety rules from its prompt):

> Verify-only task for `<TAG>`, platform `<platform>`. In a new empty folder outside any `node_modules` tree: download `SHASUMS256.txt`, `SHASUMS256.txt.minisig` and `electron-v<ver>-<platform>.zip` from the release with `gh release download`; verify the signature with `minisign -V -p build/minisign.pub -m SHASUMS256.txt` (from your clone, after `git pull`) and the zip's sha256 against `SHASUMS256.txt`; unzip; run the binary with `ELECTRON_RUN_AS_NODE=1 <binary> -p "JSON.stringify(process.versions)"`; then start it once without that variable (macOS/Windows: on the desktop; Linux: under `xvfb-run -a`) with `--version`, and once with a tiny main script that opens a `BrowserWindow` with a `<webview>` loading `about:blank` and quits after 5 s, and report the exit codes and any crash output. Report as a REPORT block with STATUS OK/BLOCKED, push it as `build/reports/<platform>-<TAG>-verify.md` on the same `reports/…` branch.

## 4. Hand out a re-run

Send the same prompt with one extra line at the top of the parameters, for example:

- `RESUME: run the script with --from test (Windows -From test); ALLOW_TEST_FAILURES=1 is approved by the coordinator for: <test names>` 
- `RESUME: series fixed in <commit>; git pull, then run with --from checkout`
- `RESUME: re-publish only: --only publish`

The agent resumes in the same build root (never wiped) and pushes a new report commit on the same branch. A changed series on the same Electron version means a new `REV`, so all three platforms rebuild (`--from checkout`).

## 5. Promote

When all three platforms verify and Erfana's own gates pass on this build (its Linux e2e and packaging dry run), the owner clears the pre-release flag: `gh release edit <TAG> -R qodeca/erfana-electron --prerelease=false`. Never delete a release asset; a bad build is superseded by a new `REV`.
