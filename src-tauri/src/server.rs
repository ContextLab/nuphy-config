//! A local socket (one JSON message per connection, reply on one
//! line), so Karabiner's `nuphy-config hyper on` and scripts reach the running app.

use crate::engine::Shared;
use serde_json::Value;
use std::io::{Read, Write};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::time::Duration;

pub fn socket_path() -> PathBuf {
    crate::data_dir().join("nuphy-config.sock")
}

pub fn serve(engine: Shared) {
    let path = socket_path();
    if path.exists() {
        if UnixStream::connect(&path).is_ok() {
            eprintln!("nuphy-config: another copy is already listening on {}", path.display());
            return;
        }
        let _ = std::fs::remove_file(&path);
    }
    let listener = match bind_private(&path) {
        Ok(l) => l,
        Err(e) => return eprintln!("nuphy-config: can't listen on {}: {e}", path.display()),
    };
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let engine = engine.clone();
            std::thread::spawn(move || answer(stream, &engine));
        }
    });
}

/// Binds the socket so only this user can reach it: its directory is 0700 and the socket 0600.
pub(crate) fn bind_private(path: &Path) -> std::io::Result<UnixListener> {
    use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
    let dir = path.parent().ok_or_else(|| std::io::Error::other("socket path has no directory"))?;
    std::fs::DirBuilder::new().recursive(true).mode(0o700).create(dir)?;
    std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))?;
    let listener = UnixListener::bind(path)?;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))?;
    Ok(listener)
}

/// The user id of the process on the other end, from the kernel (getpeereid), not from anything it sent.
fn peer_uid(s: &UnixStream) -> Option<u32> {
    use std::os::fd::AsRawFd;
    let (mut uid, mut gid) = (0, 0);
    (unsafe { libc::getpeereid(s.as_raw_fd(), &mut uid, &mut gid) } == 0).then_some(uid)
}

/// Only processes of the user running the app may drive it; root is not let in either.
pub(crate) fn peer_allowed(peer_uid: u32, my_uid: u32) -> bool {
    peer_uid == my_uid
}

fn answer(mut stream: UnixStream, engine: &Shared) {
    let me = unsafe { libc::getuid() };
    if !peer_uid(&stream).is_some_and(|uid| peer_allowed(uid, me)) {
        let _ = stream.write_all(b"error: not allowed\n");
        return;
    }
    stream.set_read_timeout(Some(Duration::from_secs(1))).ok();
    let mut buf = Vec::new();
    let mut chunk = [0u8; 65536];
    let msg = loop {
        match stream.read(&mut chunk) {
            Ok(0) | Err(_) => break serde_json::from_slice::<Value>(&buf).ok(),
            Ok(n) => {
                buf.extend_from_slice(&chunk[..n]);
                if let Ok(v) = serde_json::from_slice::<Value>(&buf) {
                    break Some(v);
                }
            }
        }
    };
    let reply = match msg {
        None => "error: not JSON".to_string(),
        Some(msg) => match engine.lock().unwrap().handle(&msg) {
            Ok(Value::Null) => "ok".to_string(),
            Ok(v) => v.to_string(),
            Err(e) => format!("error: {e}"),
        },
    };
    let _ = stream.write_all(format!("{reply}\n").as_bytes());
}

/// Client side, for the command-line mode.
pub fn send(path: &Path, msg: &str) -> Result<String, String> {
    let mut s = UnixStream::connect(path).map_err(|_| "nuphy-config isn't running".to_string())?;
    s.set_read_timeout(Some(Duration::from_secs(3))).ok();
    s.write_all(msg.as_bytes()).map_err(|e| e.to_string())?;
    let mut out = String::new();
    s.read_to_string(&mut out).map_err(|e| e.to_string())?;
    Ok(out.trim().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    /// A fresh directory under the system temp dir (short, so the socket path fits in 104 bytes).
    fn fresh_dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("nc-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        d.join("data")
    }

    #[test]
    fn socket_and_its_directory_are_private() {
        let dir = fresh_dir("perm");
        let sock = dir.join("s.sock");
        let _listener = bind_private(&sock).unwrap();
        assert_eq!(std::fs::metadata(&sock).unwrap().permissions().mode() & 0o777, 0o600);
        assert_eq!(std::fs::metadata(&dir).unwrap().permissions().mode() & 0o777, 0o700);
        let _ = std::fs::remove_dir_all(dir.parent().unwrap());
    }

    #[test]
    fn peer_uid_is_the_connecting_user() {
        let dir = fresh_dir("peer");
        let sock = dir.join("s.sock");
        let listener = bind_private(&sock).unwrap();
        let _client = UnixStream::connect(&sock).unwrap();
        let (accepted, _) = listener.accept().unwrap();
        assert_eq!(peer_uid(&accepted), Some(unsafe { libc::getuid() }));
        let _ = std::fs::remove_dir_all(dir.parent().unwrap());
    }

    #[test]
    fn only_the_same_user_is_allowed() {
        assert!(peer_allowed(501, 501));
        assert!(!peer_allowed(502, 501));
        assert!(!peer_allowed(0, 501));
    }
}
