//! Move a file or folder to the operating system's Trash, so a delete in the
//! file list can be undone the way people expect.
//!
//! No crate: the maintained options are thin wrappers over what is done here,
//! and the best-known one (`trash`) is marked unmaintained. Each platform has
//! one supported route; anything else reports an error and the frontend falls
//! back to asking about a permanent delete, in so many words.
//!
//! - macOS: move into `~/.Trash`, which is what the Trash is for files on the
//!   home volume. Finder shows them there and can delete or drag them back.
//!   (They have no "Put Back" record; that needs Finder's own scripting.)
//! - Linux: `gio trash`, from GLib, which every GTK desktop has and which
//!   implements the freedesktop.org Trash specification.
//! - Windows: not implemented; the caller falls back.

use std::path::{Path, PathBuf};

use crate::error::{Error, Result};

#[tauri::command]
pub async fn fs_trash(path: String) -> Result<()> {
    let target = PathBuf::from(&path);
    if !target.is_absolute() {
        return Err(Error::Message(format!("not a full path: {path}")));
    }
    if target.symlink_metadata().is_err() {
        return Err(Error::Message(format!("{path} does not exist")));
    }
    move_to_trash(&target).await
}

#[cfg(target_os = "macos")]
async fn move_to_trash(target: &Path) -> Result<()> {
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .ok_or_else(|| Error::Message("no home folder".into()))?;
    let trash = home.join(".Trash");
    if !trash.is_dir() {
        return Err(Error::Message("this account has no Trash folder".into()));
    }
    let name = target
        .file_name()
        .ok_or_else(|| Error::Message("nothing to move".into()))?
        .to_string_lossy()
        .into_owned();
    let taken = |candidate: &str| trash.join(candidate).symlink_metadata().is_ok();
    let destination = trash.join(free_name(&name, taken));
    // A rename never copies: it fails across volumes (an external disk has
    // its own Trash), and then nothing has been touched.
    std::fs::rename(target, destination)?;
    Ok(())
}

#[cfg(all(unix, not(target_os = "macos")))]
async fn move_to_trash(target: &Path) -> Result<()> {
    let gio = crate::env::find_on_path("gio")
        .await
        .ok_or_else(|| Error::Message("the gio tool is not installed".into()))?;
    let output = tokio::process::Command::new(gio)
        .arg("trash")
        .arg("--")
        .arg(target)
        .output()
        .await?;
    if output.status.success() {
        Ok(())
    } else {
        Err(Error::Message(
            String::from_utf8_lossy(&output.stderr).trim().to_owned(),
        ))
    }
}

#[cfg(not(unix))]
async fn move_to_trash(_target: &Path) -> Result<()> {
    Err(Error::Message(
        "moving to the Recycle Bin is not supported on this system yet".into(),
    ))
}

/// A name not yet used in the Trash: the name itself, or the name with a
/// number before its extension ("notes 2.py"), as Finder does.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn free_name(name: &str, taken: impl Fn(&str) -> bool) -> String {
    if !taken(name) {
        return name.to_owned();
    }
    let (stem, extension) = match name.rfind('.') {
        Some(dot) if dot > 0 => (&name[..dot], &name[dot..]),
        _ => (name, ""),
    };
    (2..)
        .map(|n| format!("{stem} {n}{extension}"))
        .find(|candidate| !taken(candidate))
        .unwrap_or_else(|| name.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_a_name_that_is_free() {
        assert_eq!(free_name("notes.py", |_| false), "notes.py");
    }

    #[test]
    fn numbers_a_name_that_is_taken_before_its_extension() {
        let taken = |name: &str| name == "notes.py" || name == "notes 2.py";
        assert_eq!(free_name("notes.py", taken), "notes 3.py");
    }

    #[test]
    fn numbers_a_folder_or_dotfile_at_the_end() {
        assert_eq!(free_name("data", |name| name == "data"), "data 2");
        assert_eq!(free_name(".env", |name| name == ".env"), ".env 2");
    }
}
