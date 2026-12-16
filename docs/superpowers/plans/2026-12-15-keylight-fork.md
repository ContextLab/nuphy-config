# nuphy-config (hardened Keylight fork) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn Keylight 0.4.1 (upstream commit 177bd6f) into `nuphy-config`: the same Air75 V3 configurator with every audit finding closed, no runtime path controlled by the upstream author, wired-mode diagnostics, and CI-built unsigned releases.

**Architecture:** Import upstream's git history into ContextLab/nuphy-config, then add one commit per change on top. The Rust backend (`src-tauri/src`) owns HID, the socket and the safety checks; the React UI (`src/`) only displays and asks. Safety checks live in the backend so the UI can't bypass them.

**Tech Stack:** Tauri 2, Rust (hidapi 2, serde_json), React 19 + Vite + TypeScript, pnpm 12, GitHub Actions (macos-latest).

**Spec:** `docs/superpowers/specs/2026-12-15-keylight-fork-design.md`

## Global Constraints

- App name `nuphy-config`; bundle id `org.contextlab.nuphy-config`; binary `nuphy-config`; data dir `~/Library/Application Support/nuphy-config`; socket `nuphy-config.sock`.
- Keep upstream's MIT notice ("Copyright (c) 2026 Kelvin Amoaba") and add ours; don't remove upstream's "Unofficial; not affiliated with NuPhy." line.
- Never add a command to `hid.rs`'s `ALLOWED` list.
- No network call unless the user clicks for it. No updater, no download/install path.
- Machine load is already ~15 on 12 cores: run cargo with `-j 4`, one build at a time.
- Anything published under ContextLab (README text, release notes, repo description) is drafted and shown to Jeremy before it is pushed.
- Upstream code stays in its existing files and style (long lines, doc comments on each fn); don't restructure what we don't change.

## Review Focus

1. **Both USB and Bluetooth present** (switch on wired while the BT pairing is remembered): must connect over USB, never report "bluetooth". Test in Task 7 (`diagnose` is only consulted after `open` finds no USB board; test that `diagnose` is not reached when a USB board is in the list).
2. **Board drops mid-write on a flaky dock port** (seen on this Mac: drops after 7 s and 35 s): the write returns an error, the UI shows "unstable connection", nothing retries a half-written keymap. Test in Task 7 (`unstable` counter) plus a real-hardware check in Task 9.
3. **Upstream Keylight still running** and holding the same HID device: Device page warns. Test in Task 7 (`keylight_running` against a real listening socket in a temp dir).
4. **Update check offline or rate-limited**: shows "Couldn't check for updates" and the app carries on. Test in Task 2 against an unreachable URL.
5. **Another local user connects to the socket**: refused. Test in Task 4 (`peer_allowed`).

---

### Task 1: Import upstream and get a green baseline

**Files:**
- Modify: repo root (merge upstream history), `README.md` (merge conflict: keep ours for now)
- Delete: `site/`, `scripts/release.sh`

- [ ] **Step 1:** `git remote add upstream https://github.com/AmoabaKelvin/keylight.git && git fetch upstream` then `git merge --allow-unrelated-histories 177bd6f` on a branch `fork-import`. Resolve `README.md` by keeping upstream's text for now (Task 6 rewrites it). Confirm `git log --oneline | grep 177bd6f`.
- [ ] **Step 2:** Diff the merged tree against the audited clone at `/private/tmp/claude-501/s/725344862746/scratchpad/untrusted/keylight` (`diff -r --exclude=.git`). Expected: no differences except README.md. This proves we audited what we imported.
- [ ] **Step 3:** Install pnpm 12 (`npm install -g pnpm@12`, and record it in the README's build section in Task 6). `pnpm install --frozen-lockfile`.
- [ ] **Step 4:** Baseline: `cd src-tauri && cargo test -j 4` and `pnpm build`. Expected: all upstream tests pass, the Vite build succeeds. Record the test count in `notes/`.
- [ ] **Step 5:** `git rm -r site scripts/release.sh`, commit "Import Keylight 0.4.1 (177bd6f); drop its website and laptop release script".

### Task 2: Remove the updater; add an opt-in release check

**Files:**
- Delete: `src-tauri/src/update.rs`
- Modify: `src-tauri/Cargo.toml` (drop `tauri-plugin-updater`), `src-tauri/tauri.conf.json` (drop `plugins.updater`, `createUpdaterArtifacts`; add `https://api.github.com` to CSP `connect-src`), `src-tauri/src/lib.rs` (remove `mod update`, the updater plugin, `update::*` handlers, `on_launch`, the tray "update" item and its arm; add `open_releases` command), `src/pages/Device.tsx` (Updates section)
- Create: `src/lib/release.ts`, `src/lib/release.test.ts`

**Interfaces:**
- Produces: `export async function latestRelease(url?: string): Promise<{ tag: string; url: string } | { error: string }>` (default url `https://api.github.com/repos/ContextLab/nuphy-config/releases/latest`); `export function isNewer(tag: string, current: string): boolean`; Tauri command `open_releases()` that runs `open https://github.com/ContextLab/nuphy-config/releases/latest` (fixed string, no arguments).

- [ ] **Step 1: Failing tests** in `src/lib/release.test.ts` (Node's built-in runner, `node --test`):
  - `isNewer('v0.5.0', '0.4.1') === true`, `isNewer('v0.4.1', '0.4.1') === false`, `isNewer('v0.4.0', '0.4.1') === false`, `isNewer('v0.10.0', '0.9.9') === true`, `isNewer('garbage', '0.4.1') === false`.
  - `await latestRelease('http://127.0.0.1:9/')` resolves to an object with an `error` key (real connection refusal, no stub).
  - `await latestRelease()` against the real GitHub API resolves to either `{tag, url}` or `{error}` with error mentioning 404 (no release exists yet); it never throws.
- [ ] **Step 2:** `node --test src/lib/release.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement `release.ts`. Add the `pnpm test` script: `"test": "node --test src/lib/*.test.ts"`.
- [ ] **Step 4:** `pnpm test` → PASS.
- [ ] **Step 5:** Remove the updater from Rust and config as listed. Device page "Updates": shows the current version, a **Check for updates** button that calls `latestRelease`, and if `isNewer`, a **Download page** button that invokes `open_releases`. Nothing runs at launch.
- [ ] **Step 6:** `grep -rn -i -E 'updater|latest.json|AmoabaKelvin|minisign|pubkey' src src-tauri --include='*.rs' --include='*.ts' --include='*.tsx' --include='*.json' --include='*.toml'` → no hits (Cargo.lock regenerates). `cargo test -j 4`, `pnpm build` → pass.
- [ ] **Step 7:** Commit "Remove the self-updater; add an opt-in check that only opens our releases page".

### Task 3: Open-at-login is opt-in

**Files:** Modify `src-tauri/src/lib.rs:248-252`

- [ ] **Step 1:** Delete the `if first_run { let _ = app.autolaunch().enable(); }` block and its comment. The existing `autostart` command and Device switch stay.
- [ ] **Step 2:** Real check after Task 9's build: fresh data dir, launch the app, `ls ~/Library/LaunchAgents | grep -i nuphy` → nothing; flip the Device switch → plist appears; flip back → gone.
- [ ] **Step 3:** Commit "Open at login is off until the user turns it on".

### Task 4: Lock down the socket

**Files:** Modify `src-tauri/src/server.rs`, `src-tauri/Cargo.toml` (add `libc = "0.2"`)

**Interfaces:**
- Produces: `pub(crate) fn bind_private(path: &Path) -> std::io::Result<UnixListener>` (creates the parent dir with mode 0700, binds, then sets the socket to 0600); `pub(crate) fn peer_allowed(peer_uid: u32, my_uid: u32) -> bool`; `fn peer_uid(s: &UnixStream) -> Option<u32>` via `libc::getpeereid`.

- [ ] **Step 1: Failing tests** in `server.rs` `#[cfg(test)]`, on a real socket in a fresh temp dir:
  - `bind_private` → `metadata(sock).permissions().mode() & 0o777 == 0o600` and parent dir `== 0o700`.
  - A real `UnixStream::connect` to it, then `peer_uid(&accepted) == Some(unsafe { libc::getuid() })`.
  - `peer_allowed(501, 501)`, `!peer_allowed(502, 501)`, `!peer_allowed(0, 501)` (root is not let in either).
- [ ] **Step 2:** `cargo test -j 4 server::` → FAIL.
- [ ] **Step 3:** Implement. `serve` uses `bind_private`; `answer` drops the connection with `error: not allowed` when `peer_uid` is `None` or not allowed.
- [ ] **Step 4:** `cargo test -j 4` → PASS.
- [ ] **Step 5:** Commit "Socket: private directory and file mode, same-user peers only".

### Task 5: Backend refuses dangerous key words and bad macro bytes

**Files:** Modify `src-tauri/src/engine.rs` (`check_key_word` ~1319, `macro_write` ~1079)

**Interfaces:**
- Produces: `const BLOCKED_WORDS: [u16; 3] = [0x7E00, 0x7E13, 0x7E27];` (Boot, Reset, factory Debug; from `src/lib/keycodes.ts:220-225`); `fn macro_bytes(msg: &Value) -> Result<Vec<u8>, String>`.

- [ ] **Step 1: Failing tests** in engine.rs tests:
  - `check_key_word(0, 0x7E00).is_err()`, same for `0x7E13`, `0x7E27`; `check_key_word(0, 0x0004).is_ok()` (A); existing advanced-key tests unchanged.
  - Through the real `handle` path: `{"op":"key_set","layer":0,"index":0,"word":0x7E00}` returns Err before any HID write (works with no board attached).
  - `macro_bytes` on 2048 zeros → Ok; with one element `256` → Err; `-1` → Err; `"a"` → Err; `1.5` → Err; length 2047 → Err.
- [ ] **Step 2:** `cargo test -j 4 engine::` → FAIL.
- [ ] **Step 3:** Implement: `check_key_word` returns `Err(format!("{word:#06x} is blocked: it can reset the board or stop it typing"))` for `BLOCKED_WORDS`; `macro_write` uses `macro_bytes`.
- [ ] **Step 4:** `cargo test -j 4` → PASS. Commit "Refuse Boot/Reset/Debug key words and out-of-range macro bytes in the backend".

### Task 6: Rename to nuphy-config and lock the dev server

**Files:** `src-tauri/tauri.conf.json` (productName, identifier, copyright `"Kelvin Amoaba; Contextual Dynamics Lab"`), `src-tauri/Cargo.toml` (`name = "nuphy-config"`, lib `nuphy_config_lib`), `src-tauri/src/*.rs` (data dir, socket name, user-facing strings, CLI usage, Karabiner rule descriptions and the executable path they run), `src/**` user-facing "Keylight" strings, `index.html`, `package.json` name, `LICENSE` (add our line under upstream's), `README.md`, `RELEASING.md`, `dev/api.ts`

- [ ] **Step 1:** Rename. Karabiner: rules installed by upstream (described "Keylight: …") are recognized and re-pointed, as upstream's `karabiner.rs` already does for older names; add a test in `karabiner.rs` that a rule JSON with the old description and old path is rewritten to the new path.
- [ ] **Step 2:** `grep -rn -i keylight src src-tauri/src index.html package.json src-tauri/tauri.conf.json` → only attribution lines and the Karabiner migration.
- [ ] **Step 3:** `dev/api.ts`: reject with 403 any request whose `Origin` header is set and isn't the dev server's own origin. Verify for real: `pnpm dev`, then `curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Origin: https://evil.example' localhost:<port>/api/daemon -d '{"op":"state"}'` → `403`; same without Origin → not 403.
- [ ] **Step 4:** Draft README: what it is, credit and link to Keylight, the changes from upstream (the audit list), install steps (the Gatekeeper "Open Anyway" flow and `xattr -dr com.apple.quarantine`), wired-mode tips (switch, accessory approval, dock power), build from source with pnpm 12, "Unofficial; not affiliated with NuPhy." **Show the draft to Jeremy before committing.**
- [ ] **Step 5:** `cargo test -j 4`, `pnpm test`, `pnpm build` → pass. Commit "Rename to nuphy-config; lock the dev API to its own origin".

### Task 7: Wired-mode diagnostics

**Files:** `src-tauri/src/hid.rs` (Error, `open`), `src-tauri/src/engine.rs` (drop tracking, state), `src/pages/Device.tsx:48-63`, `src/App.tsx:~199`, `src/components/Page.tsx`

**Interfaces:**
- Produces in hid.rs: `Error::BluetoothOnly` (Display `"bluetooth"`); `pub struct Seen { pub vid: u16, pub pid: u16, pub product: String, pub bluetooth: bool }`; `pub fn diagnose(seen: &[Seen]) -> Error` returning, in order: `DongleOnly` if a VID 0x19F5 / PID 0x2620 device; `BluetoothOnly` if a `bluetooth` device whose product starts with a board name from `boards::all()` (e.g. "Air75 V3"); the existing QMK `Unsupported`; else `Unplugged`. `open` builds `Vec<Seen>` from hidapi (`bus_type() == BusType::Bluetooth`) and calls `diagnose` only after no USB board opened.
- Produces in engine.rs: `pub(crate) fn unstable(drops: &[Instant], now: Instant) -> bool` (true when 2 or more drops within the last 120 s); state gains `"unstable": bool` and `"keylight_running": bool`; `pub(crate) fn keylight_running(sock: &Path) -> bool` (true if a connect to upstream's `~/Library/Application Support/Keylight/keylight.sock` succeeds).

- [ ] **Step 1: Failing tests:**
  - `diagnose(&[])` is `Unplugged`; a `Seen{vid:0x07D7,pid:0,product:"Air75 V3-1",bluetooth:true}` → `BluetoothOnly`; dongle plus BT → `DongleOnly`; a BT mouse "MX Master 4 M" → `Unplugged`.
  - `unstable`: no drops false; one drop false; two drops 30 s apart, now just after → true; two drops 200 s ago → false.
  - `keylight_running`: a temp path with nothing → false; a real `UnixListener` bound there → true.
- [ ] **Step 2:** `cargo test -j 4` → FAIL. **Step 3:** Implement. Engine pushes `Instant::now()` in `drop_kb` and keeps the last 10.
- [ ] **Step 4:** UI copy (show Jeremy before committing):
  - bluetooth: "Your keyboard is connected over Bluetooth. Settings need the USB cable: plug it in and flip the switch on the keyboard to wired."
  - unplugged: a checklist covering the switch on wired, a cable that carries data, then "On a dock? Plug into the Mac directly once and click Allow when macOS asks about the accessory (System Settings → Privacy & Security → Allow accessories to connect). Then move it back."
  - unstable: "The keyboard keeps dropping off USB. Some dock ports can't power it: try a port on the Mac or another dock port."
  - keylight_running: "Keylight is also running. Quit it so the two apps don't write to the keyboard at the same time."
- [ ] **Step 5:** Real-hardware check: switch to wireless → within 5 s state.error is `"bluetooth"`; back to wired → connected. `cargo test -j 4`, `pnpm build` → pass. Commit "Say why the keyboard can't be reached: Bluetooth, dongle, dock approval, unstable port".

### Task 8: CI: tests on every push, release on tag

**Files:** Create `.github/workflows/ci.yml`; modify `.github/workflows/release.yml`

- [ ] **Step 1:** `ci.yml` on push and pull_request, macos-latest: `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm build`, `cd src-tauri && cargo test`.
- [ ] **Step 2:** `release.yml`: drop `TAURI_SIGNING_*` env vars and updater text; release name `nuphy-config __VERSION__`; zip `nuphy-config-$version-universal.zip`; release body drafted and shown to Jeremy (keeps "Unofficial; not affiliated with NuPhy."). Tag check against `tauri.conf.json` version stays.
- [ ] **Step 3:** Push the branch (after Jeremy OKs the push); `gh run watch` on ci.yml → green. Run release.yml by `workflow_dispatch` → a draft release with a universal zip; download it, `lipo -archs` shows `x86_64 arm64`. Delete the draft.
- [ ] **Step 4:** Commit "CI: test on push; release unsigned universal app from tags only".

### Task 9: End-to-end on the real board

**Files:** `notes/`, `docs/screenshots/` (replace upstream screenshots)

- [ ] **Step 1:** `pnpm app:build`; copy to `/Applications`, clear quarantine, launch. App opens; Device shows "Connected by USB cable", firmware `1.0.23.6`, ANSI, Mac mode.
- [ ] **Step 2:** Before any write, confirm a keymap and macro backup file exists in `~/Library/Application Support/nuphy-config/backups/`.
- [ ] **Step 3:** Remap one key (Mac layer 1, an unused Fn-layer key) and check it types the new key; restore it; it types the original.
- [ ] **Step 4:** Set solid red, then an effect, then restore the original lighting; side lights static blue then restore. Look at the board each time.
- [ ] **Step 5:** Try to assign Boot via the CLI socket (`nuphy-config send '{"op":"key_set","layer":1,"index":0,"word":32256}'`) → `error: 0x7e00 is blocked…`; the board keeps typing.
- [ ] **Step 6:** Screenshots of every page; check each by eye; replace upstream's.
- [ ] **Step 7:** Run Task 3's login-item check. Update notes; commit.

## Execution notes

- Tasks 2–5 each touch different files and can be reviewed independently; 6 renames across files and must come after them; 7 after 6; 8 and 9 last.
- After any fix in one task, rerun every check (cargo test, pnpm test, pnpm build) before committing.
