# Surface Embed test on Windows – handoff (2026-12-17)

Owner: "later we will run windows tests in a different session".

- Builds: /Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314/builds/win_arm64 and win_x64 (CI run 36056188399 of electron/electron#54314; GitHub copies expire 2026-12-23 20:38 UTC).
- Source: /Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314/source/ (Electron d2ebbd30, Chromium 155.0.8046.0, Node v24.21.0; checksums OK).
- Test app to reuse: /Users/marcinobel/Projects/erfana/.local/downloads/electron-surface-embed-pr54314/probe-app/ (macOS) and probe-app-linux/.
- Same 12 checks as macOS and Linux: see surface-embed-macos-test.md and surface-embed-linux-test.md in this folder.
- Windows extra: Erfana's menu layer is off on Windows today, so check 2 (DOM overlay over a live page) matters most there.
- Context: recommendation.md in this folder.
