//! Fitting in with the desktop SPAWN is launched on: files handed over on the
//! command line, the title bar on tiling window managers, and the Omarchy
//! theme. Rust only reads files and the environment here; what to do with the
//! answers is decided in TypeScript.

use std::path::{Path, PathBuf};
use std::time::Duration;

use tauri::Emitter;

/// Event sent to the webview when Omarchy switches theme.
const THEME_EVENT: &str = "omarchy-theme";

/// Files and folders named on the command line (`spawn main.py`, or "Open
/// with SPAWN" in a file manager, which runs the launcher entry's
/// `Exec=spawn %F`). Relative paths are resolved against the directory SPAWN
/// was started in; options (anything starting with `-`) are skipped.
#[tauri::command]
pub fn launch_paths() -> Vec<String> {
    let cwd = std::env::current_dir().unwrap_or_default();
    paths_from_args(std::env::args_os().skip(1), &cwd)
}

fn paths_from_args<I>(args: I, cwd: &Path) -> Vec<String>
where
    I: IntoIterator<Item = std::ffi::OsString>,
{
    args.into_iter()
        .filter(|arg| !arg.to_string_lossy().starts_with('-'))
        .map(PathBuf::from)
        .map(|path| {
            if path.is_absolute() {
                path
            } else {
                cwd.join(path)
            }
        })
        .filter(|path| path.exists())
        .map(|path| path.to_string_lossy().into_owned())
        .collect()
}

/// Hyprland can allocate a tile smaller than GTK's minimum. The oversized
/// surface is then scaled into the tile while pointer coordinates stay
/// unscaled. Let the compositor choose both dimensions, including stacked tiles.
pub fn adapt_window_limits(config: &mut tauri::Config, wayland_session: bool) {
    if cfg!(target_os = "linux") && wayland_session {
        for window in &mut config.app.windows {
            if window.label == "main" {
                window.min_width = None;
                window.min_height = None;
            }
        }
    }
}

/// Whether to drop the window's title bar. Tiling window managers place and
/// close windows themselves, so a GTK title bar with minimise / maximise /
/// close buttons only costs a row of screen there. `SPAWN_TITLEBAR=1` keeps
/// it, `SPAWN_TITLEBAR=0` drops it anywhere.
pub fn hide_titlebar() -> bool {
    hide_titlebar_for(|name| std::env::var(name).ok())
}

fn hide_titlebar_for(var: impl Fn(&str) -> Option<String>) -> bool {
    if let Some(choice) = var("SPAWN_TITLEBAR") {
        return matches!(choice.trim(), "0" | "false" | "off" | "no");
    }
    if !cfg!(target_os = "linux") {
        return false;
    }
    if ["HYPRLAND_INSTANCE_SIGNATURE", "SWAYSOCK", "NIRI_SOCKET"]
        .iter()
        .any(|name| var(name).is_some_and(|v| !v.is_empty()))
    {
        return true;
    }
    let desktop = var("XDG_CURRENT_DESKTOP")
        .unwrap_or_default()
        .to_lowercase();
    desktop
        .split(':')
        .any(|part| matches!(part, "hyprland" | "sway" | "niri" | "river"))
}

/// Omarchy keeps the active theme under its state directory; `theme/` holds
/// the palette and `theme.generation` changes on every switch.
fn omarchy_current() -> Option<PathBuf> {
    let state = std::env::var_os("XDG_STATE_HOME")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local/state"))
        })?;
    Some(state.join("omarchy").join("current"))
}

/// The active Omarchy palette (`colors.toml`), or none when this is not an
/// Omarchy machine.
#[tauri::command]
pub async fn omarchy_colors() -> Option<String> {
    let path = omarchy_current()?.join("theme").join("colors.toml");
    tokio::fs::read_to_string(path).await.ok()
}

/// Tell the webview when Omarchy switches theme. Does nothing off Omarchy.
/// One small file read a second is cheaper than a recursive watch on a
/// directory Omarchy replaces wholesale on every switch.
pub fn watch_omarchy_theme(app: tauri::AppHandle) {
    let Some(current) = omarchy_current() else {
        return;
    };
    if !current.is_dir() {
        return;
    }
    let marker = current.join("theme.generation");
    let read = move || std::fs::read_to_string(&marker).unwrap_or_default();
    let spawned = std::thread::Builder::new()
        .name("omarchy-theme".into())
        .spawn(move || {
            let mut seen = read();
            loop {
                std::thread::sleep(Duration::from_secs(1));
                let now = read();
                if now != seen {
                    seen = now;
                    // The window may be gone during shutdown; nothing to do then.
                    let _ = app.emit(THEME_EVENT, ());
                }
            }
        });
    if let Err(err) = spawned {
        eprintln!("spawn: not watching the Omarchy theme: {err}");
    }
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;
    use std::ffi::OsString;

    fn env(pairs: &'static [(&'static str, &'static str)]) -> impl Fn(&str) -> Option<String> {
        move |name| {
            pairs
                .iter()
                .find(|(key, _)| *key == name)
                .map(|(_, value)| (*value).to_string())
        }
    }

    #[test]
    fn launch_paths_keep_existing_files_and_resolve_relative_ones() {
        let dir = std::env::temp_dir().join(format!("spawn-args-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("temp dir");
        let file = dir.join("main.py");
        std::fs::write(&file, "print(1)\n").expect("temp file");

        let args = [
            "--flag",
            "main.py",
            "missing.py",
            file.to_str().expect("utf-8 path"),
        ]
        .map(OsString::from);
        let found = paths_from_args(args, &dir);

        let expected = file.to_string_lossy().into_owned();
        assert_eq!(found, vec![expected.clone(), expected]);
        std::fs::remove_dir_all(&dir).expect("cleanup");
    }

    #[test]
    fn the_override_wins_everywhere() {
        assert!(hide_titlebar_for(env(&[("SPAWN_TITLEBAR", "0")])));
        assert!(!hide_titlebar_for(env(&[
            ("SPAWN_TITLEBAR", "1"),
            ("HYPRLAND_INSTANCE_SIGNATURE", "abc"),
        ])));
    }

    #[test]
    fn wayland_tiles_can_shrink_below_the_desktop_minimum() {
        let mut config = tauri::Config::default();
        config.app.windows.push(tauri::utils::config::WindowConfig {
            min_width: Some(720.0),
            min_height: Some(480.0),
            ..Default::default()
        });
        for session in [false, true] {
            adapt_window_limits(&mut config, session);
            let main = &config.app.windows[0];
            let limits = if session && cfg!(target_os = "linux") {
                (None, None)
            } else {
                (Some(720.0), Some(480.0))
            };
            assert_eq!((main.min_width, main.min_height), limits);
        }
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn tiling_window_managers_lose_the_titlebar() {
        assert!(hide_titlebar_for(env(&[(
            "HYPRLAND_INSTANCE_SIGNATURE",
            "abc"
        )])));
        assert!(hide_titlebar_for(env(&[("XDG_CURRENT_DESKTOP", "sway")])));
        assert!(hide_titlebar_for(env(&[(
            "XDG_CURRENT_DESKTOP",
            "Hyprland"
        )])));
        assert!(!hide_titlebar_for(env(&[("XDG_CURRENT_DESKTOP", "GNOME")])));
        assert!(!hide_titlebar_for(env(&[])));
    }

    #[cfg(not(target_os = "linux"))]
    #[test]
    fn other_systems_keep_the_titlebar() {
        assert!(!hide_titlebar_for(env(&[(
            "HYPRLAND_INSTANCE_SIGNATURE",
            "abc"
        )])));
    }
}
