//! Interpreter discovery: which Pythons exist and what they are.
//!
//! Metamorphosis (the environment switcher) in the frontend owns the policy;
//! this module only answers factual questions by running interpreters.

use std::path::{Path, PathBuf};
use std::process::{Output, Stdio};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tokio::io::AsyncReadExt;
use tokio::process::Command;

use crate::error::{Error, Result};

pub mod locations;
pub mod ml;

pub mod discover;
pub use discover::Candidate;

/// What an interpreter says about itself. Produced by `env_probe`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PythonInfo {
    pub executable: String,
    pub version: String,
    pub prefix: String,
    pub platform: String,
}

const PROBE: &str = "import sys, json; print(json.dumps({\
    'executable': sys.executable, \
    'version': '%d.%d.%d' % sys.version_info[:3], \
    'prefix': sys.prefix, \
    'platform': sys.platform}))";

/// List interpreters worth offering, most project-specific first, the
/// operating system's own Python last. Never fails.
#[tauri::command]
pub async fn env_discover(brood: Option<String>) -> Vec<Candidate> {
    discover::discover(brood.as_deref()).await
}

const ALIAS_TIMEOUT: Duration = Duration::from_secs(3);
const PROBE_TIMEOUT: Duration = Duration::from_secs(8);

/// Drain both pipes while waiting. Keep ownership of the child outside the
/// deadline so a timeout can explicitly terminate and reap it before retrying.
async fn probe_output(cmd: &mut Command, limit: Duration) -> std::io::Result<Output> {
    let mut child = crate::proc::prepare(cmd)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()?;
    wait_for_probe(&mut child, limit).await
}

/// Observe exit without reaping. A wrapper may exit while a grandchild still
/// holds a pipe. Until we reap the group leader its PID cannot be recycled.
#[cfg(unix)]
async fn probe_succeeded(pid: u32) -> std::io::Result<bool> {
    loop {
        // SAFETY: waitid writes a siginfo_t for our own child. Zeroing si_pid
        // also covers systems that leave the buffer untouched on WNOHANG.
        let mut info: libc::siginfo_t = unsafe { std::mem::zeroed() };
        let rc = unsafe {
            libc::waitid(
                libc::P_PID,
                pid,
                &mut info,
                libc::WEXITED | libc::WNOWAIT | libc::WNOHANG,
            )
        };
        if rc < 0 {
            let error = std::io::Error::last_os_error();
            if error.kind() == std::io::ErrorKind::Interrupted {
                continue;
            }
            return Err(error);
        }
        // SAFETY: WEXITED selects child exit events, which carry these fields.
        if unsafe { info.si_pid() } != 0 {
            return Ok(info.si_code == libc::CLD_EXITED && unsafe { info.si_status() } == 0);
        }
        // Only needed if both pipes closed before the process exited.
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
}

/// The child must have been spawned with proc::prepare.
async fn wait_for_probe(
    child: &mut tokio::process::Child,
    limit: Duration,
) -> std::io::Result<Output> {
    let mut stdout = Vec::new();
    let mut stderr = Vec::new();
    let result = tokio::time::timeout(limit, async {
        let mut out = child
            .stdout
            .take()
            .ok_or_else(|| std::io::Error::other("missing stdout"))?;
        let mut err = child
            .stderr
            .take()
            .ok_or_else(|| std::io::Error::other("missing stderr"))?;
        #[cfg(not(unix))]
        {
            let (status, _, _) = tokio::try_join!(
                child.wait(),
                out.read_to_end(&mut stdout),
                err.read_to_end(&mut stderr)
            )?;
            Ok(status)
        }
        #[cfg(unix)]
        {
            tokio::try_join!(out.read_to_end(&mut stdout), err.read_to_end(&mut stderr))?;
            let pid = child
                .id()
                .ok_or_else(|| std::io::Error::other("missing probe PID"))?;
            if !probe_succeeded(pid).await? {
                crate::proc::kill_tree(pid);
            }
            child.wait().await
        }
    })
    .await
    .unwrap_or_else(|_| {
        Err(std::io::Error::new(
            std::io::ErrorKind::TimedOut,
            "Python probe timed out",
        ))
    });
    match result {
        Ok(status) => Ok(Output {
            status,
            stdout,
            stderr,
        }),
        Err(error) => {
            #[cfg(unix)]
            {
                // ECHILD means we no longer own this PID. Never signal a stale ID.
                if error.raw_os_error() == Some(libc::ECHILD) {
                    return Err(error);
                }
                if let Some(pid) = child.id() {
                    crate::proc::kill_tree(pid);
                }
            }
            let _ = child.start_kill();
            child.wait().await?;
            Err(error)
        }
    }
}

/// Ask an interpreter to describe itself.
#[tauri::command]
pub async fn env_probe(python: String) -> Result<PythonInfo> {
    let mut cmd = Command::new(&python);
    if is_python_alias(Path::new(&python)) {
        cmd.env("PYTHON_MANAGER_AUTOMATIC_INSTALL", "false")
            .arg("-I");
    }
    cmd.args(["-c", PROBE]);
    let output = probe_output(&mut cmd, PROBE_TIMEOUT).await?;
    if !output.status.success() {
        return Err(Error::Message(format!(
            "{python} did not answer the probe: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        )));
    }
    serde_json::from_slice(&output.stdout)
        .map_err(|err| Error::Message(format!("unreadable probe output from {python}: {err}")))
}

/// Absolute path of an executable on PATH, or none. Used to find tools
/// such as a language server without shelling out to `which`.
#[tauri::command]
pub async fn env_which(name: String) -> Option<String> {
    if name.contains(['/', '\\']) || name.is_empty() {
        return None;
    }
    find_on_path(&name)
        .await
        .map(|p| p.to_string_lossy().into_owned())
}

/// Path to `uv` if it is installed, so the chrome can say so.
#[tauri::command]
pub async fn env_uv_path() -> Option<String> {
    find_on_path("uv")
        .await
        .map(|p| p.to_string_lossy().into_owned())
}

/// Walk PATH for an executable, like `which`, without a dependency.
pub async fn find_on_path(name: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    let names = executable_names(name, cfg!(windows));
    let paths = std::env::split_paths(&path)
        .flat_map(|dir| names.iter().map(move |n| dir.join(n)))
        .collect::<Vec<_>>();
    first_usable(paths.into_iter(), ALIAS_TIMEOUT).await
}

// Store and Install Manager interpreters can share the App Installer name.
// With arguments the placeholder returns failure instead of opening the Store.
async fn first_usable(paths: impl Iterator<Item = PathBuf>, limit: Duration) -> Option<PathBuf> {
    for path in paths.filter(|path| is_executable(path)) {
        if !is_python_alias(&path) {
            return Some(path);
        }
        let mut cmd = Command::new(&path);
        cmd.env("PYTHON_MANAGER_AUTOMATIC_INSTALL", "false").args([
            "-I",
            "-S",
            "-c",
            "print('SPAWN-Python')",
        ]);
        if probe_output(&mut cmd, limit)
            .await
            .is_ok_and(|out| out.status.success() && out.stdout.trim_ascii() == b"SPAWN-Python")
        {
            return Some(path);
        }
    }
    None
}

fn is_python_alias(path: &Path) -> bool {
    cfg!(windows)
        && path
            .parent()
            .and_then(Path::file_name)
            .is_some_and(|dir| dir.eq_ignore_ascii_case("WindowsApps"))
        && path.file_name().is_some_and(|name| {
            name.eq_ignore_ascii_case("python.exe") || name.eq_ignore_ascii_case("python3.exe")
        })
}

/// File names that run as `name`. On Windows that is `name.exe` or a
/// `.cmd`/`.bat` shim (npm installs `pyright-langserver.cmd` next to an
/// extensionless shell script that Windows cannot start), never the bare name
/// unless it already carries an extension.
fn executable_names(name: &str, windows: bool) -> Vec<String> {
    if !windows {
        return vec![name.to_owned()];
    }
    let lower = name.to_ascii_lowercase();
    let exts = [".exe", ".cmd", ".bat", ".com"];
    if exts.iter().any(|ext| lower.ends_with(ext)) {
        return vec![name.to_owned()];
    }
    exts.iter().map(|ext| format!("{name}{ext}")).collect()
}

#[cfg(unix)]
fn is_executable(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    path.metadata()
        .map(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
        .unwrap_or(false)
}

#[cfg(not(unix))]
fn is_executable(path: &Path) -> bool {
    path.is_file()
}

/// Never let a probe pop a console window on Windows.
pub(super) fn quiet(cmd: &mut Command) -> &mut Command {
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000);
    cmd
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    #[cfg(windows)]
    fn alias_probe_is_limited_to_generic_windowsapps_names() {
        for name in [
            r"C:\Microsoft\WindowsApps\Python.EXE",
            "C:/WindowsApps/python3.exe",
        ] {
            assert!(is_python_alias(Path::new(name)));
        }
        for name in [
            "C:/env/python.exe",
            "C:/WindowsApps/python3.13.exe",
            "C:/WindowsApps/uv.exe",
        ] {
            assert!(!is_python_alias(Path::new(name)));
        }
    }

    #[tokio::test]
    async fn timed_out_probe_is_reaped_before_returning() {
        // Reuse the test binary as a sleeping interpreter without a shell or Python.
        if std::env::var_os("SPAWN_TEST_SLEEPING_PROBE").is_some() {
            std::thread::sleep(Duration::from_secs(10));
            return;
        }
        let mut cmd = Command::new(std::env::current_exe().expect("test binary"));
        let mut child = crate::proc::prepare(&mut cmd)
            .args([
                "--exact",
                "env::tests::timed_out_probe_is_reaped_before_returning",
            ])
            .env("SPAWN_TEST_SLEEPING_PROBE", "1")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .expect("spawn fixture");
        let error = wait_for_probe(&mut child, Duration::from_millis(250))
            .await
            .expect_err("deadline");
        assert_eq!(error.kind(), std::io::ErrorKind::TimedOut);
        assert!(child.id().is_none());
        assert!(!child.try_wait().expect("wait").expect("exited").success());
    }

    #[cfg(unix)]
    async fn check_wrapper(script: &str, exit: Option<i32>) {
        use tokio::io::{AsyncBufReadExt, BufReader};
        let mut cmd = Command::new("sh");
        let mut child = crate::proc::prepare(&mut cmd)
            .args(["-c", script])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .expect("wrapper");
        // Wait for the fixture to be ready before starting the probe deadline.
        let mut line = String::new();
        tokio::time::timeout(
            Duration::from_secs(3),
            BufReader::new(child.stdout.as_mut().expect("pipe")).read_line(&mut line),
        )
        .await
        .expect("fixture deadline")
        .expect("read PID");
        let pid: i32 = line.trim().parse().expect("descendant PID");
        let result = wait_for_probe(&mut child, Duration::from_millis(250)).await;
        assert!(child.id().is_none());
        if let Some(code) = exit {
            assert_eq!(result.expect("output").status.code(), Some(code));
        } else {
            assert_eq!(
                result.expect_err("timeout").kind(),
                std::io::ErrorKind::TimedOut
            );
        }
        tokio::time::timeout(Duration::from_secs(2), async {
            // SAFETY: signal zero only checks for existence.
            while unsafe { libc::kill(pid, 0) } == 0 {
                // Container init may leave a dead orphan waiting to be reaped.
                #[cfg(target_os = "linux")]
                if std::fs::read_to_string(format!("/proc/{pid}/stat"))
                    .is_ok_and(|stat| stat.contains(") Z "))
                {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
        })
        .await
        .expect("descendant survived");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn timeout_stops_wrapper_and_descendant() {
        check_wrapper("sleep 6 & echo $!; wait", None).await;
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn timeout_stops_pipe_holder_after_wrapper_exits() {
        check_wrapper("sleep 6 & echo $!; exit 0", None).await;
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn failed_probe_keeps_status_and_stops_detached_output() {
        check_wrapper("sleep 6 >/dev/null 2>&1 & echo $!; exit 7", Some(7)).await;
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn repeated_timeouts_leave_runtime_and_discovery_usable() {
        for _ in 0..3 {
            let mut cmd = Command::new("sleep");
            cmd.arg("6");
            let probe = probe_output(&mut cmd, Duration::from_millis(150));
            tokio::pin!(probe);
            tokio::select! {
                result = &mut probe => panic!("probe finished before heartbeat: {result:?}"),
                () = tokio::time::sleep(Duration::from_millis(10)) => {}
            }
            assert_eq!(
                probe.await.expect_err("timeout").kind(),
                std::io::ErrorKind::TimedOut
            );
        }
        let mut cmd = Command::new(find_on_path("sh").await.expect("discover shell"));
        cmd.args(["-c", "printf ready; printf diagnostic >&2"]);
        let result = probe_output(&mut cmd, PROBE_TIMEOUT).await.expect("probe");
        assert!(result.status.success());
        assert_eq!(result.stdout, b"ready");
        assert_eq!(result.stderr, b"diagnostic");
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn failed_windows_alias_does_not_hide_next_interpreter() {
        let root = std::env::temp_dir().join(format!("spawn-alias-{}", std::process::id()));
        let dir = root.join("WindowsApps");
        std::fs::create_dir_all(&dir).expect("fixture folder");
        let alias = dir.join("python.exe");
        std::fs::write(&alias, b"invalid executable").expect("broken alias");
        let next = std::env::current_exe().expect("valid path");
        let found = first_usable([alias.clone(), next.clone()].into_iter(), ALIAS_TIMEOUT).await;
        std::fs::remove_file(alias).expect("cleanup");
        std::fs::remove_dir(dir).expect("cleanup");
        std::fs::remove_dir(root).expect("cleanup");
        assert_eq!(found, Some(next));
    }

    #[test]
    fn project_venvs_is_empty_without_a_venv() {
        let dir = std::env::temp_dir().join(format!("spawn-env-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("temp dir");
        assert!(discover::project_venvs(&dir).is_empty());
        std::fs::remove_dir_all(&dir).expect("cleanup");
    }

    #[cfg(unix)]
    #[test]
    fn venv_python_finds_bin_python() {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("spawn-venv-test-{}", std::process::id()));
        let bin = dir.join(".venv/bin");
        std::fs::create_dir_all(&bin).expect("temp dir");
        let python = bin.join("python");
        std::fs::write(&python, "#!/bin/sh\n").expect("write");
        std::fs::set_permissions(&python, std::fs::Permissions::from_mode(0o755)).expect("chmod");
        assert_eq!(
            discover::project_venvs(&dir),
            vec![python.to_string_lossy().into_owned()]
        );
        std::fs::remove_dir_all(&dir).expect("cleanup");
    }

    #[tokio::test]
    async fn find_on_path_locates_a_shell() {
        // Every CI image has some shell; on Windows `cmd` is always present.
        let name = if cfg!(windows) { "cmd" } else { "sh" };
        assert!(find_on_path(name).await.is_some());
    }

    #[test]
    fn windows_names_prefer_exe_then_shims_and_skip_the_bare_script() {
        assert_eq!(
            executable_names("pyright-langserver", true),
            vec![
                "pyright-langserver.exe",
                "pyright-langserver.cmd",
                "pyright-langserver.bat",
                "pyright-langserver.com"
            ]
        );
        assert_eq!(executable_names("uv.EXE", true), vec!["uv.EXE"]);
        assert_eq!(executable_names("uv", false), vec!["uv"]);
    }

    #[tokio::test]
    async fn find_on_path_misses_nonsense() {
        assert!(
            find_on_path("spawn-definitely-not-a-real-binary")
                .await
                .is_none()
        );
    }
}
