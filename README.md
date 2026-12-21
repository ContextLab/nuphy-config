# nuphy-config

A Mac app for the NuPhy Air75 V3: lighting, keymaps, macros and advanced keys, set over the USB cable.

nuphy-config is a fork of [Keylight](https://github.com/AmoabaKelvin/keylight) by Kelvin Amoaba (version 0.4.1, commit `177bd6f`). Keylight did the hard part: working out NuPhy's undocumented protocol and building the app. This fork was read line by line before anything was changed, and it removes the parts that let code reach your Mac without your say. See [What this fork changes](#what-this-fork-changes).

## Features

These come from Keylight:

- **Lighting.** Solid colour, gradient, rainbow or one colour per row, plus the keyboard's 19 built-in effects and 8 built-in shapes, with speed, direction and brightness.
- **Shapes.** Paint keys by hand, with a mirror mode, or start from a preset. Shapes are layers drawn on top of the theme, and each one can be hidden.
- **Side lights.** Static, breathe, neon or off, in any colour.
- **Colours.** Pick a swatch, use the macOS colour picker, or type hex (`#9600ff`) or RGB (`150, 0, 255`).
- **Keymap.** Remap any key on any of the eight layers, four for Mac mode and four for Windows. The knob's left turn, right turn and press are keys too. The app backs up your whole keymap before the first change.
- **Profiles.** Settings are saved on the Mac for each keyboard model. Plug in another keyboard of the same model and it gets the same lighting, keys, macros, sleep and typing settings by itself, after a backup of what was on it. A new model starts from the last keyboard's settings. The first keyboard you ever connect is only read: its own settings become the first profile.
- **Macros.** Record a macro by typing it, or build it key by key, for each of the 32 slots in Mac and Windows mode.
- **Advanced keys.** SOCD pairs, Tap Dance (a tap, a double tap and a hold on one key) and Toggle.
- **Hyper highlighting and Karabiner setup.** Hold Right ⌘ and only the keys you've bound to Hyper shortcuts light up. One click adds three Karabiner-Elements rules.
- **Device settings.** Auto-sleep timers, the typing filter, open at login, firmware version and OS mode.
- **Menu bar and command line.** Closing the window leaves the app in the menu bar. A `nuphy-config` command and a local socket are there for scripts and Karabiner.

Other NuPhy IO boards (Air65 V3, Air100 V3, Kick75, Node75, Node100, Halo V2) are detected and can have their lighting set once you opt in on the Device page. See Keylight's [supported boards table](https://github.com/AmoabaKelvin/keylight#supported-boards).

## What this fork changes

| Upstream Keylight | nuphy-config |
|-|-|
| Checks the author's GitHub for updates once a day by itself, and installs builds signed with his key when you click Install | Checks only when you click **Check for updates** (on the Device page or in the menu bar), and installs only when you then click **Update and restart**. Updates come from this repo's releases and must be signed with this project's key, or the app refuses them. |
| Releases can be built on the author's laptop | Releases are built only by GitHub Actions from a tagged commit. |
| Turns on open at login the first time it runs | Open at login is off until you turn it on, and then starts in the menu bar without opening the window. |
| The control socket takes commands from any process | The socket's folder is private to you (0700), the socket is 0600, and the app checks that every connection comes from your own user account. |
| The keymap backend accepts the Boot, Reset and Debug key codes | The backend refuses them on keys and inside Tap Dance and Toggle entries, so no window, script or socket client can assign them. Macro bytes outside 0-255 are refused instead of silently cut down. On stock Fn layers that already have Reset or Debug, those keys are left as they are when you reset a layer. |
| The `pnpm dev` server takes requests from any website | It refuses other origins and non-local host names. |
| "Not connected" | The app says why it can't reach the keyboard: it's on Bluetooth, it's on the 2.4G dongle, or it keeps dropping off USB. If nothing is found, it shows a checklist (mode switch, cable, accessory approval on a dock). |

## Requirements

- macOS 13 or later, Apple silicon or Intel.
- A NuPhy Air75 V3 connected with a **USB cable**, with the keyboard's mode switch on **wired**. Bluetooth and the 2.4G dongle only carry keystrokes, so settings can't travel over them. You can keep typing wirelessly; settings you make stay on the keyboard.
- [Karabiner-Elements](https://karabiner-elements.pqrs.org), only for the Hyper key and Caps Lock rules.

Tested on an ANSI Air75 V3 with firmware 1.0.17.6. Keylight's protocol notes were traced on firmware 1.0.23.6.

### If the keyboard doesn't show up over USB

1. Check the switch is on wired. On wireless, the cable only charges it.
2. On a dock or hub: plug the keyboard straight into the Mac once and click **Allow** when macOS asks about the accessory (System Settings → Privacy & Security → Allow accessories to connect). After that it works through the dock too.
3. If it connects and then goes dark every few seconds, the port may not supply enough power. Try a port on the Mac itself or a different dock port.

## Install

Download `nuphy-config-<version>-universal.zip` from [Releases](https://github.com/ContextLab/nuphy-config/releases/latest), unzip it and move `nuphy-config.app` to Applications.

The app isn't signed with an Apple Developer ID, so macOS blocks the first launch. Open it once, then go to System Settings → Privacy & Security and click **Open Anyway**. Or clear the quarantine flag:

```sh
xattr -dr com.apple.quarantine /Applications/nuphy-config.app
```

Later versions install from inside the app: **Device → Updates → Check for updates**.

If you have upstream Keylight installed, quit it first. The two apps shouldn't talk to the keyboard at the same time.

nuphy-config keeps its settings in `~/Library/Application Support/nuphy-config`. It doesn't read Keylight's folder, so themes, shapes and Hyper keys set in Keylight have to be set again. What is stored on the keyboard itself (keymaps, macros and advanced keys) carries over.

### Build from source

You need Node.js, pnpm 12 (`npm install -g pnpm@12`), a recent stable Rust toolchain and the Xcode Command Line Tools.

```sh
pnpm install --frozen-lockfile
pnpm test                         # JavaScript tests
(cd src-tauri && cargo test)      # Rust tests
pnpm app:build
```

The app is written to `src-tauri/target/release/bundle/macos/nuphy-config.app`. `pnpm app` runs it with hot reload.

Releases also need the update-signing key, in the `TAURI_SIGNING_PRIVATE_KEY` repository secret. The matching public key is in `src-tauri/tauri.conf.json`; a copy built with a different key can't be updated to these releases.

## Command line

The app's executable is also a command. Most commands talk to the running app, so open it first.

```sh
alias nuphy-config=/Applications/nuphy-config.app/Contents/MacOS/nuphy-config

nuphy-config hyper on              # light only the Hyper keys (Karabiner sends this while Right ⌘ is held)
nuphy-config hyper off
nuphy-config caps-toggle           # flip Caps Lock through macOS, so the keyboard's caps light follows
nuphy-config setup-karabiner       # add the Karabiner rules
nuphy-config send '{"op":"state"}' # print the full state as JSON
```

The full list of operations is in `Engine::handle` in [`src-tauri/src/engine.rs`](src-tauri/src/engine.rs). The socket is at `~/Library/Application Support/nuphy-config/nuphy-config.sock`.

## Safety

The app writes to your keyboard's memory, so it limits what it can send:

- **An allowlist of 22 commands.** Every packet goes through one function, which refuses any command not on the list. See `ALLOWED` in [`src-tauri/src/hid.rs`](src-tauri/src/hid.rs).
- **Never bootloader, reset or wipe.** Firmware update mode `0xEF`, factory reset `0xF1` and the wipe commands `0xB4`, `0xB7`, `0xBA` and `0xBD` aren't on the list. The Boot, Reset and Debug key codes can't be put on a key or in a Tap Dance or Toggle entry.
- **Keymap backup before the first write**, to `~/Library/Application Support/nuphy-config/backups/`.
- **Karabiner backup.** The first edit to `karabiner.json` copies the original to `karabiner.json.nuphy-config-backup`.
- **Few writes.** Lighting changes send only the keys that changed.

## How it works

A [Tauri 2](https://tauri.app) app. The Rust side talks to the keyboard's vendor HID interface over USB with [hidapi](https://github.com/ruabmbua/hidapi-rs) and runs a socket for the command line. The window is React. Keylight's author worked out the protocol from NuPhy IO and the keyboard's firmware:

- [docs/PROTOCOL.md](docs/PROTOCOL.md): packet format, command table, lighting, sleep and typing settings, and which commands are dangerous.
- [docs/KEYMAP.md](docs/KEYMAP.md): key matrix, stock keymaps, keycodes, macros and advanced keys.

## Disclaimer

Unofficial; not affiliated with or endorsed by NuPhy. NuPhy, Air75 and the other keyboard names are trademarks of their owners. Use it at your own risk.

## License

[MIT](LICENSE). © 2026 Kelvin Amoaba (Keylight); changes © 2026 Contextual Dynamics Lab.
