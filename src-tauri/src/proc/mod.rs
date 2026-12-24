//! Child-process management: the Rust side of a spawn.
//!
//! The frontend asks for a process with `proc_spawn`, passing a `Channel`.
//! Every byte the child writes arrives on that channel in order as a
//! `ProcEvent`, decoded to text with `Utf8Stream`. The frontend can write to
//! stdin, close stdin, or kill the child by id. Nothing here knows what Python
//! is; the same command will later run the pool and the language server.

mod child;
mod kill;
mod utf8;

use std::collections::HashMap;
use std::sync::Arc;

use serde::Deserialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};
use tokio::sync::{Mutex, oneshot};

use crate::error::{Error, Result};

pub use child::ProcEvent;
pub use kill::{kill_tree, prepare};

/// What the frontend sends to start a process.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpawnRequest {
    pub program: String,
    #[serde(default)]
    pub args: Vec<String>,
    pub cwd: Option<String>,
    #[serde(default)]
    pub env: HashMap<String, String>,
    /// Pace output to what the frontend can draw; the frontend must then
    /// call `proc_ack` after each batch. See `child::Flow`.
    #[serde(default)]
    pub flow_control: bool,
    /// A folder to put first on the child's PYTHONPATH (kept ahead of any
    /// PYTHONPATH SPAWN itself was started with, which is preserved).
    #[serde(default)]
    pub python_path: Option<String>,
}

/// The matplotlib backend that puts `plt.show()` in the results for programs
/// started with Run. See the file's own header.
const RUN_BACKEND_SOURCE: &str = include_str!("spawn_run_backend.py");

/// Write the Run helpers where a Python interpreter can import them, and
/// return that folder (to be passed back as `python_path`).
#[tauri::command]
pub fn run_support_dir(app: AppHandle) -> Result<String> {
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|err| Error::Message(format!("no cache dir: {err}")))?
        .join("run");
    std::fs::create_dir_all(&dir)?;
    let path = dir.join("spawn_run_backend.py");
    // Rewrite only when the content changed, so the file's mtime stays stable.
    if std::fs::read_to_string(&path).ok().as_deref() != Some(RUN_BACKEND_SOURCE) {
        std::fs::write(&path, RUN_BACKEND_SOURCE)?;
    }
    Ok(dir.to_string_lossy().into_owned())
}

/// Handles the registry keeps for a live child.
struct Handle {
    pid: Option<u32>,
    stdin: Arc<Mutex<Option<tokio::process::ChildStdin>>>,
    kill: Option<oneshot::Sender<()>>,
    flow: child::Flow,
}

/// All live children, keyed by a SPAWN-side id (not the OS pid, which the
/// frontend never needs and which can be reused by the OS).
#[derive(Default)]
pub struct ProcRegistry {
    next_id: std::sync::Mutex<u32>,
    procs: std::sync::Mutex<HashMap<u32, Handle>>,
}

impl ProcRegistry {
    fn allocate_id(&self) -> u32 {
        let mut next = lock_or_recover(&self.next_id);
        *next += 1;
        *next
    }

    fn insert(&self, id: u32, handle: Handle) {
        lock_or_recover(&self.procs).insert(id, handle);
    }

    fn remove(&self, id: u32) -> Option<Handle> {
        lock_or_recover(&self.procs).remove(&id)
    }

    /// OS pid of a live child, for signalling.
    #[cfg(unix)]
    pub fn pid(&self, id: u32) -> Option<u32> {
        lock_or_recover(&self.procs).get(&id).and_then(|h| h.pid)
    }

    /// Kill every live child and its descendants, synchronously. Called when
    /// the app exits: Tauri ends the process without dropping the async
    /// tasks that own the children, so `kill_on_drop` never fires there.
    pub fn kill_all(&self) {
        let pids: Vec<u32> = lock_or_recover(&self.procs)
            .values()
            .filter_map(|h| h.pid)
            .collect();
        for pid in pids {
            kill_tree(pid);
        }
    }

    fn stdin(&self, id: u32) -> Result<Arc<Mutex<Option<tokio::process::ChildStdin>>>> {
        lock_or_recover(&self.procs)
            .get(&id)
            .map(|h| Arc::clone(&h.stdin))
            .ok_or(Error::NoSuchProcess(id))
    }
}

/// A poisoned mutex only means another thread panicked while holding it; the
/// map itself is still usable, so recover rather than propagate the panic.
fn lock_or_recover<T>(m: &std::sync::Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    match m.lock() {
        Ok(guard) => guard,
        Err(poisoned) => poisoned.into_inner(),
    }
}

/// Start a child, register it, and pump its output to `on_event`. Shared by
/// plain spawns and the pool, which adds a socket on top.
pub fn launch(
    registry: &Arc<ProcRegistry>,
    request: &SpawnRequest,
    on_event: Channel<ProcEvent>,
) -> Result<u32> {
    let id = registry.allocate_id();
    let (kill_tx, kill_rx) = oneshot::channel();
    let spawned = child::spawn(request)?;
    let flow = child::Flow::new(request.flow_control);

    registry.insert(
        id,
        Handle {
            pid: spawned.pid(),
            stdin: Arc::clone(&spawned.stdin),
            kill: Some(kill_tx),
            flow: flow.clone(),
        },
    );

    let registry_for_task = Arc::clone(registry);
    tokio::spawn(async move {
        child::run(spawned, kill_rx, flow, on_event).await;
        registry_for_task.remove(id);
    });

    Ok(id)
}

#[tauri::command]
pub async fn proc_spawn(
    registry: State<'_, Arc<ProcRegistry>>,
    request: SpawnRequest,
    on_event: Channel<ProcEvent>,
) -> Result<u32> {
    launch(&registry, &request, on_event)
}

#[tauri::command]
pub async fn proc_write(
    registry: State<'_, Arc<ProcRegistry>>,
    id: u32,
    data: String,
) -> Result<()> {
    use tokio::io::AsyncWriteExt;
    let stdin = registry.stdin(id)?;
    let mut guard = stdin.lock().await;
    let pipe = guard.as_mut().ok_or(Error::StdinClosed(id))?;
    pipe.write_all(data.as_bytes()).await?;
    pipe.flush().await?;
    Ok(())
}

#[tauri::command]
pub async fn proc_close_stdin(registry: State<'_, Arc<ProcRegistry>>, id: u32) -> Result<()> {
    let stdin = registry.stdin(id)?;
    // Dropping the pipe sends EOF; Python's input() then raises EOFError.
    stdin.lock().await.take();
    Ok(())
}

#[tauri::command]
pub async fn proc_kill(registry: State<'_, Arc<ProcRegistry>>, id: u32) -> Result<()> {
    // The entry stays until the run task removes it, so a second Stop (or
    // quitting the app) can still reach a child that is slow to die. A child
    // that has already gone is not an error: Stop pressed in the instant a
    // program finishes has simply nothing left to do.
    let kill = lock_or_recover(&registry.procs)
        .get_mut(&id)
        .and_then(|handle| handle.kill.take());
    if let Some(kill) = kill {
        // The receiver may already be gone if the child exited on its own.
        let _ = kill.send(());
    }
    Ok(())
}

/// The frontend has drawn the last batch of output; send the next one.
#[tauri::command]
pub async fn proc_ack(registry: State<'_, Arc<ProcRegistry>>, id: u32) -> Result<()> {
    if let Some(handle) = lock_or_recover(&registry.procs).get(&id) {
        handle.flow.ack.notify_one();
    }
    Ok(())
}
