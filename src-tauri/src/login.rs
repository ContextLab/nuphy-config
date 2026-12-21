//! Open at login: macOS starts the app with `HIDDEN`, and it then stays in the menu bar.

use std::path::Path;

pub const HIDDEN: &str = "--hidden";

/// Whether the app should come up with its window closed.
pub fn hidden(mut args: impl Iterator<Item = String>) -> bool {
    args.any(|a| a == HIDDEN)
}

/// Whether the login item at `plist` starts `exe` without `HIDDEN`: one made by an older version,
/// which would open the window. Someone else's file, or another copy's, is left alone.
pub fn outdated(plist: &Path, exe: &str) -> bool {
    let Ok(v) = plist::Value::from_file(plist) else { return false };
    let args = v.as_dictionary().and_then(|d| d.get("ProgramArguments")).and_then(|a| a.as_array());
    args.is_some_and(|a| a.len() == 1 && a[0].as_string() == Some(exe))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_login_start_hides_the_window() {
        let args = |a: &[&str]| a.iter().map(|s| s.to_string()).collect::<Vec<_>>().into_iter();
        assert!(hidden(args(&["nuphy-config", HIDDEN])));
        assert!(!hidden(args(&["nuphy-config"])));
        assert_eq!(crate::cli(&[HIDDEN.to_string()]), None, "it starts the app, not a command");
    }

    #[test]
    fn an_old_login_item_is_spotted() {
        let path = std::env::temp_dir().join(format!("nuphy-login-{}.plist", std::process::id()));
        let write = |args: &[&str]| {
            let args = args.iter().map(|a| plist::Value::from(*a)).collect::<Vec<_>>();
            let d = plist::Dictionary::from_iter([("ProgramArguments", plist::Value::Array(args))]);
            plist::Value::Dictionary(d).to_file_xml(&path).unwrap();
        };
        write(&["/A.app/x"]);
        assert!(outdated(&path, "/A.app/x"));
        assert!(!outdated(&path, "/B.app/x"), "another copy's");
        write(&["/A.app/x", HIDDEN]);
        assert!(!outdated(&path, "/A.app/x"));
        std::fs::remove_file(&path).unwrap();
        assert!(!outdated(&path, "/A.app/x"), "open at login is off");
    }
}
