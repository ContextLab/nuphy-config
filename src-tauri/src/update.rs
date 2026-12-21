//! Updating in place, only when the user clicks. The check reads `latest.json` from this repository's
//! latest GitHub release. An update is installed only if it's signed with the project's release key:
//! the public half is in tauri.conf.json, and the plugin refuses anything else.

use serde::Serialize;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;
use tauri::AppHandle;
use tauri_plugin_updater::{Error, Update, UpdaterExt};

/// Without these a stalled connection leaves the app checking, or installing, for ever.
const CHECK: Duration = Duration::from_secs(20);
const DOWNLOAD: Duration = Duration::from_secs(600);

#[derive(Serialize)]
pub struct Found {
    version: String,
}

fn explain(e: Error) -> String {
    match e {
        Error::ReleaseNotFound => "no update information on GitHub yet".into(),
        Error::Reqwest(_) => "couldn't reach GitHub. Check the internet connection".into(),
        e => e.to_string(),
    }
}

async fn latest(app: &AppHandle) -> Result<Option<Update>, String> {
    app.updater_builder().timeout(CHECK).build().map_err(explain)?.check().await.map_err(explain)
}

/// The newer version on GitHub, or None if this one is the latest.
#[tauri::command]
pub async fn update_check(app: AppHandle) -> Result<Option<Found>, String> {
    Ok(latest(&app).await?.map(|u| Found { version: u.version }))
}

/// Downloads `version`, checks its signature, replaces this app with it and starts it again.
#[tauri::command]
pub async fn update_install(app: AppHandle, version: String) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let bundle = bundle_of(&exe).ok_or("only the installed app can update itself")?;
    let mut update = latest(&app).await?.ok_or("this is already the latest version")?;
    if update.version != version {
        return Err(format!("version {} has come out since; check again", update.version));
    }
    update.timeout = Some(DOWNLOAD); // for the whole download
    update.download_and_install(|_, _| {}, || {}).await.map_err(explain)?;
    reopen_after(std::process::id(), &bundle).map_err(|e| format!("version {version} is installed, but couldn't restart ({e}). Quit and open nuphy-config again"))?;
    app.exit(0);
    Ok(())
}

/// The .app that `exe` runs from.
fn bundle_of(exe: &Path) -> Option<PathBuf> {
    exe.ancestors().find(|p| p.extension().is_some_and(|e| e == "app")).map(Path::to_path_buf)
}

/// Opens `bundle` once process `pid` has gone, so two copies never compete for the keyboard and the
/// socket. It runs in its own process group: when macOS started the app at login, launchd kills
/// whatever is left in the app's group. `open` can fail for a moment just after an app quits.
fn reopen_after(pid: u32, bundle: &Path) -> std::io::Result<()> {
    const SCRIPT: &str = r#"while kill -0 "$1" 2>/dev/null; do sleep 0.1; done
for i in 1 2 3 4 5 6 7 8 9 10; do /usr/bin/open "$2" && exit; sleep 0.5; done"#;
    Command::new("/bin/sh").args(["-c", SCRIPT, "sh", &pid.to_string()]).arg(bundle).process_group(0).spawn().map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_bundled_app_updates_itself() {
        let app = Path::new("/Applications/nuphy-config.app");
        assert_eq!(bundle_of(&app.join("Contents/MacOS/nuphy-config")).as_deref(), Some(app));
        assert_eq!(bundle_of(Path::new("/src/target/debug/nuphy-config")), None);
    }
}
