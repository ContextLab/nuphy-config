# Hardened Keylight fork for the NuPhy Air75 V3: design

Date: 2026-12-15
Repo: ContextLab/nuphy-config (public)

## Intent

A Mac app to configure a NuPhy Air75 V3 (keymaps, lighting, macros and the rest) that
Jeremy can trust and that other people can install as an unsigned app. The starting point
is Keylight (github.com/AmoabaKelvin/keylight, MIT, v0.4.1, commit 177bd6f), whose author
Jeremy doesn't know. So every line we ship from it has to be read, and the author must not
be able to change our users' installed app.

## Goals

- Everything Keylight does on the Air75 V3 still works: lighting (themes, effects,
  shapes, side lights), keymap on all 8 layers plus the knob, macros, SOCD / Tap Dance /
  Toggle, device settings, the menu bar, the CLI.
- No code path that the upstream author controls at runtime: no updater signed with his
  key, no fetches from his domains.
- Close the audit's findings (below).
- Wired mode can be diagnosed from inside the app: it says clearly why it can't reach
  the board (Bluetooth only, 2.4G dongle, no NuPhy device on USB, so check the switch,
  cable or dock port), not just "not connected".
- Released as an unsigned (ad-hoc signed) .app built by GitHub Actions from a tagged
  commit, with install instructions for the Gatekeeper prompt.

## Non-goals

- Settings over Bluetooth or the 2.4G dongle. The board has no vendor channel there
  (upstream PROTOCOL.md).
- Firmware updates, bootloader, factory reset. Those commands stay off the allow-list.
- QMK/VIA NuPhy boards.
- Apple Developer ID signing and notarization (could come later).

## Anti-goals

- Anything that reads what the user types outside the macro recorder in its own window.
- Any network call made without the user asking for it.
- Loosening the HID command allow-list to get a feature working.

## Audit findings and what we do about each

The audit was a read-only review of upstream at 177bd6f.

| Finding | Change |
|-|-|
| Updater uses the author's minisign key and endpoint, checks daily with no opt-out (tauri.conf.json, update.rs) | Remove tauri-plugin-updater and update.rs. Replace with an opt-in "Check for updates" that asks the GitHub API for our latest release tag and opens the release page. It never downloads or installs anything. |
| Releases can be built on the author's laptop (scripts/release.sh) | Releases come only from our CI workflow on a tag. Delete release.sh or rewrite it to just tag and push. |
| Open-at-login enabled silently on first run (lib.rs) | Off by default; a switch on the Device page. |
| Unix socket with default permissions, no auth (server.rs) | Create the directory 0700 and the socket 0600, and check the peer's uid (getpeereid) before accepting a message. |
| dev/api.ts dev server takes POSTs from any origin | Reject requests whose Origin isn't the dev server's own. |
| Backend `key_set` accepts Boot (0x7E00), Reset (0x7E13), 0x7E27 | Refuse them in the Rust backend, with a test. The UI can't override it. |
| Macro bytes truncated with `as u8` (engine.rs) | Range-check them and reject out-of-range values, with a test. |
| Identifier com.kelvinamoaba.keylight, name, copyright | New bundle id and name. Keep the MIT notice for upstream and add ours. |

## Approaches considered

1. **Hardened fork (chosen by Jeremy).** Keep Tauri 2 + Rust + React, apply the changes
   above. We reuse traced protocol work that was tested on this exact board and firmware.
2. Clean-room Swift rewrite from upstream's PROTOCOL.md and KEYMAP.md. Native and fully
   ours, but weeks of work, with a risk of protocol mistakes on real hardware.
3. Run upstream as-is, built from source without the updater. Fastest, but there's
   nothing of our own to give other people.

## How the fork is made

- Import upstream's git history (an `upstream` remote, merged into our `main`) so that
  attribution and blame survive. Later upstream changes come in only through a reviewed
  merge, never automatically.
- Our changes go on top as separate, readable commits: one per audit fix, then the
  rename, then features.
- The `site/` folder (the author's website) is removed.

## Wired-mode diagnostics (new)

The Device page and the menu bar show one connection state:

- Board on USB with the vendor interface: connected (as today).
- No NuPhy USB device, but an Air75 on Bluetooth (IOKit / `system_profiler` data): "Your
  Air75 is connected over Bluetooth. Settings need the USB cable: flip the switch to
  wired."
- NuPhy 2.4G dongle on USB (PID 0x2620): the same kind of message for the dongle.
- Nothing found: a checklist covering the switch, a data-capable cable, and macOS's
  accessory approval. On this Mac (macOS on Apple silicon, 2026-12-15) the board in wired
  mode got no data connection at all through a dock port: nothing on the USB bus and no
  kernel USB messages. Plugged directly into the Mac, it asked to allow the accessory.
  After that approval, the same dock port worked. So the checklist's first step for a
  dock is: plug in directly once, click Allow, then move back to the dock
  (System Settings > Privacy & Security > "Allow accessories to connect").

## Testing

- Upstream's Rust unit tests plus new ones for each audit fix (blocked key words, macro
  range, socket permissions and peer check).
- On the real board (ANSI Air75 V3), once it is on USB: read firmware, read and write a
  keymap entry and restore it, set and restore lighting, check the backups get written.
  Back up the board's keymap and macros before the first write.
- Screenshots of each page, checked by eye.
- The unsigned build installs and opens on this Mac after the Gatekeeper step.

## Decided by Claude (Jeremy can override)

- Remove the self-updater rather than run our own signing key (no secret to manage, and
  users get updates by downloading).
- Keep the Karabiner/Hyper/Tinycast features, behind the hardened socket.
- Keep the experimental support for other boards, still opt-in as upstream has it.

## Decided by Jeremy

- Approach: hardened fork (2026-12-15).
- App name: `nuphy-config` (the repo name). Bundle id `org.contextlab.nuphy-config`
  (Claude's call). The README states that the project isn't affiliated with NuPhy.

## Found while testing wired mode (2026-12-15)

On this Mac, the board on wired mode through the user's dock (a T4801 Dock) connected and
then dropped off USB after 35 s and 7 s, with all lights going off until a key was pressed.
Plugged directly into the Mac, it stayed up. The user's Air75 V1 worked on the same dock
port with the same cable. So the connection screen also has to handle a board that keeps
dropping: count reconnects, and after a couple suggest a port that can supply more power.

## Changed 2026-12-21: updates in place

The user asked for an update check plus "update in place", which replaces the decision above to have no
updater. It's back with our own signing key and only ever acts on a click: `src-tauri/src/update.rs`,
`plugins.updater` in tauri.conf.json, and `TAURI_SIGNING_PRIVATE_KEY` in the release workflow.
