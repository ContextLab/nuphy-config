//! nuphy-config: lights, shapes and keys for the NuPhy Air75 V3.
//!
//! The app owns the keyboard connection itself (engine + hid), keeps running in the menu bar, and
//! listens on a local socket so Karabiner can tell it when Hyper is held (`nuphy-config hyper on`).

mod boards;
mod caps;
mod engine;
mod hid;
mod karabiner;
mod layout;
mod login;
mod profile;
#[cfg(test)]
mod mockboard;
mod server;
mod update;

use engine::{Engine, Shared};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, RunEvent, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

pub fn home() -> PathBuf {
    PathBuf::from(std::env::var("HOME").unwrap_or_default())
}

/// Settings and the socket. Short on purpose: socket paths are limited to 104 bytes.
pub fn data_dir() -> PathBuf {
    home().join("Library/Application Support/nuphy-config")
}

/// The executable Karabiner should call: the installed app's, wherever it lives.
fn bin_path() -> String {
    std::env::current_exe().map(|p| p.display().to_string()).unwrap_or_else(|_| "/Applications/nuphy-config.app/Contents/MacOS/nuphy-config".into())
}

/// Command-line mode: `nuphy-config hyper on|off`, `nuphy-config caps-toggle`, `nuphy-config send '{json}'`.
/// Returns an exit code when the arguments were a command, None to start the app.
pub fn cli(args: &[String]) -> Option<i32> {
    let msg = match args.first().map(String::as_str)? {
        "hyper" => json!({ "op": "hyper", "on": args.get(1).map(String::as_str) == Some("on") }).to_string(),
        "send" => args.get(1).cloned().unwrap_or_default(),
        "caps-toggle" => {
            return Some(match caps::toggle() {
                Ok(_) => 0,
                Err(e) => {
                    eprintln!("{e}");
                    1
                }
            });
        }
        "setup-karabiner" => {
            let bin = bin_path();
            return Some(match karabiner::repoint(&bin).and_then(|n| Ok((n, karabiner::install(&bin)?))) {
                Ok((n, added)) => {
                    println!("repointed {n} command(s); added {} rule(s){}", added.len(), if added.is_empty() { String::new() } else { format!(": {}", added.join(", ")) });
                    0
                }
                Err(e) => {
                    eprintln!("{e}");
                    1
                }
            });
        }
        "help" | "--help" | "-h" => {
            println!("nuphy-config [hyper on|off | caps-toggle | setup-karabiner | send '<json>']  (no arguments: open the app)");
            return Some(0);
        }
        _ => return None,
    };
    match server::send(&server::socket_path(), &msg) {
        Ok(reply) => {
            if reply != "ok" {
                println!("{reply}");
            }
            Some(if reply.starts_with("error") { 1 } else { 0 })
        }
        Err(e) => {
            eprintln!("{e}");
            1.into()
        }
    }
}

struct AppState {
    engine: Shared,
}

#[tauri::command]
async fn daemon(state: tauri::State<'_, AppState>, msg: Value) -> Result<Value, String> {
    let engine = state.engine.clone();
    tauri::async_runtime::spawn_blocking(move || engine.lock().unwrap().handle(&msg)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn karabiner_rules() -> Result<Value, String> {
    karabiner::rules(&bin_path())
}

#[tauri::command]
fn karabiner_set(description: String, enabled: bool) -> Result<(), String> {
    karabiner::set_enabled(&description, enabled)
}

/// Adds nuphy-config's rules (Hyper, Caps Lock as Control, both Shifts) and points old ones at this app.
#[tauri::command]
fn karabiner_install() -> Result<Vec<String>, String> {
    let bin = bin_path();
    karabiner::repoint(&bin)?;
    karabiner::install(&bin)
}

#[tauri::command]
fn open_karabiner() -> Result<(), String> {
    let installed = std::path::Path::new("/Applications/Karabiner-Elements.app").exists();
    let target = if installed { "/Applications/Karabiner-Elements.app" } else { "https://karabiner-elements.pqrs.org" };
    Command::new("open").arg(target).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Opens our releases page in the browser, for when updating in place fails.
#[tauri::command]
fn open_releases() -> Result<(), String> {
    Command::new("open").arg("https://github.com/ContextLab/nuphy-config/releases/latest").spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn autostart(app: AppHandle, on: Option<bool>) -> Result<bool, String> {
    let launcher = app.autolaunch();
    match on {
        Some(true) => launcher.enable().map_err(|e| e.to_string())?,
        Some(false) => launcher.disable().map_err(|e| e.to_string())?,
        None => {}
    }
    launcher.is_enabled().map_err(|e| e.to_string())
}

fn show_main(app: &AppHandle) {
    let _ = app.show(); // after a login start the whole app is hidden
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// The menu bar menu: quick themes without opening the window.
fn tray_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
    let menu = Menu::with_items(
        app,
        &[
            &item("open", "Open nuphy-config")?,
            &PredefinedMenuItem::separator(app)?,
            &item("theme:warm", "Warm")?,
            &item("theme:stripes", "Stripes")?,
            &item("theme:rainbow", "Rainbow")?,
            &item("theme:wave", "Wave")?,
            &item("theme:off", "Lights off")?,
            &PredefinedMenuItem::separator(app)?,
        ],
    )?;
    menu.append(&item("update", "Check for Updates…")?)?;
    menu.append(&item("quit", "Quit nuphy-config")?)?;
    Ok(menu)
}

fn tray(app: &AppHandle) -> tauri::Result<()> {
    let menu = tray_menu(app)?;
    let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?;
    TrayIconBuilder::with_id("nuphy-config")
        .icon(icon)
        .icon_as_template(true)
        .tooltip("nuphy-config")
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, event| {
            let msg = match event.id().as_ref() {
                "open" => return show_main(app),
                "quit" => return app.exit(0),
                "update" => {
                    show_main(app);
                    let _ = app.emit("check-updates", ());
                    return;
                }
                "theme:warm" => json!({ "op": "base", "name": "solid", "color": [255, 170, 110], "level": 100 }),
                "theme:stripes" => json!({ "op": "base", "name": "stripes", "level": 100 }),
                "theme:rainbow" => json!({ "op": "base", "name": "rainbow", "level": 100 }),
                "theme:wave" => json!({ "op": "base", "name": "effect", "mode": 6, "speed": 2, "direction": 0, "rgb": true, "level": 100 }),
                "theme:off" => json!({ "op": "base", "name": "off" }),
                _ => return,
            };
            let engine = app.state::<AppState>().engine.clone();
            std::thread::spawn(move || {
                let _ = engine.lock().unwrap().handle(&msg);
            });
        })
        .build(app)?;
    Ok(())
}

/// First run: bring over settings from nuphyd (the script nuphy-config grew out of), if there are any.
fn state_path() -> PathBuf {
    let path = data_dir().join("state.json");
    let old = home().join(".local/state/nuphy/state.json");
    if !path.exists() && old.exists() {
        let _ = std::fs::create_dir_all(data_dir());
        let _ = std::fs::copy(&old, &path);
    }
    path
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let engine: Shared = Arc::new(Mutex::new(Engine::new(state_path())));
    engine.lock().unwrap().flush();
    server::serve(engine.clone());
    {
        let engine = engine.clone();
        std::thread::spawn(move || {
            let mut n: u64 = 0;
            loop {
                std::thread::sleep(Duration::from_millis(250));
                n += 1;
                engine.lock().unwrap().tick(n);
            }
        });
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![login::HIDDEN])))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(AppState { engine })
        .setup(move |app| {
            tray(app.handle())?;
            // Open at login stays off until the user turns it on in Device. One turned on in an older
            // version is brought up to date, so it stops opening the window.
            let agent = home().join("Library/LaunchAgents").join(format!("{}.plist", app.package_info().name));
            if login::outdated(&agent, &bin_path()) {
                if let Err(e) = app.autolaunch().enable() {
                    eprintln!("nuphy-config: couldn't update the login item: {e}");
                }
            }
            // The window is created hidden (tauri.conf.json), so a login start never flashes it.
            if !login::hidden(std::env::args()) {
                show_main(app.handle());
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window keeps nuphy-config in the menu bar, still driving the lights.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![daemon, karabiner_rules, karabiner_set, karabiner_install, open_karabiner, autostart, open_releases, update::update_check, update::update_install])
        .build(tauri::generate_context!())
        .expect("error while building nuphy-config")
        .run(|app, event| {
            match event {
                RunEvent::Reopen { .. } => show_main(app),
                // macOS makes a starting app the active one: hand the focus straight back at login.
                RunEvent::Ready if login::hidden(std::env::args()) => {
                    let _ = app.hide();
                }
                _ => {}
            }
        });
}
