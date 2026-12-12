//! Spawning one child and pumping its pipes to the frontend.

use std::process::Stdio;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::Duration;

use serde::Serialize;
use tauri::ipc::Channel;
use tokio::io::AsyncReadExt;
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::{Mutex, Notify, mpsc, oneshot};
use tokio::task::JoinHandle;

use super::SpawnRequest;
use super::utf8::Utf8Stream;
use crate::error::Result;

/// Everything the frontend hears about a running process, in order.
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ProcEvent {
    Started {
        pid: Option<u32>,
    },
    Stdout {
        text: String,
    },
    Stderr {
        text: String,
    },
    /// The child ended. `code` is `None` when a signal ended it on Unix.
    Exit {
        code: Option<i32>,
        signal: Option<i32>,
    },
    /// Something went wrong on our side (a pipe read failed, for example).
    Croak {
        message: String,
    },
}

pub struct Spawned {
    child: Child,
    pub stdin: Arc<Mutex<Option<ChildStdin>>>,
}

impl Spawned {
    pub fn pid(&self) -> Option<u32> {
        self.child.id()
    }
}

/// How output is paced on its way to the frontend.
///
/// `Channel::send` never blocks: without pacing, a program that prints in an
/// endless loop is read at full speed and its output piles up in the webview
/// faster than the page can draw it, until the window stops answering. With
/// `paced`, each batch waits for the page to say it has drawn the last one,
/// so the queue fills, the pumps stop reading, and the child blocks on its
/// own pipe, the way it would on a slow terminal.
#[derive(Clone)]
pub struct Flow {
    /// Wait for an acknowledgement after each batch of output.
    pub paced: bool,
    /// The frontend drew the last batch.
    pub ack: Arc<Notify>,
    /// Stop was pressed: whatever is still queued is thrown away.
    pub discard: Arc<AtomicBool>,
}

impl Flow {
    pub fn new(paced: bool) -> Self {
        Self {
            paced,
            ack: Arc::new(Notify::new()),
            discard: Arc::new(AtomicBool::new(false)),
        }
    }
}

/// Adjacent chunks of one stream are sent as one event up to this size.
const MAX_BATCH: usize = 64 * 1024;
/// A page that never acknowledges (hidden window, a bug) must not stall the
/// run for good; after this long the next batch goes anyway.
const ACK_TIMEOUT: Duration = Duration::from_secs(1);
/// After the child has exited: how often to look at whether its pipes are
/// still moving, and how many quiet looks in a row mean something else is
/// holding them open (a process the program started and left behind).
const DRAIN_POLL: Duration = Duration::from_millis(250);
const DRAIN_IDLE_POLLS: u32 = 8;

/// Read size per pipe read. Large enough that a chatty training loop does not
/// cost a syscall per line, small enough that output still feels live.
const READ_CHUNK: usize = 16 * 1024;

pub fn spawn(request: &SpawnRequest) -> Result<Spawned> {
    let mut cmd = Command::new(&request.program);
    cmd.args(&request.args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    if let Some(cwd) = &request.cwd {
        cmd.current_dir(cwd);
    }
    for (key, value) in &request.env {
        cmd.env(key, value);
    }
    if let Some(first) = &request.python_path {
        cmd.env(
            "PYTHONPATH",
            python_path(first, std::env::var_os("PYTHONPATH")),
        );
    }

    super::kill::prepare(&mut cmd);

    let mut child = cmd.spawn()?;
    let stdin = child.stdin.take();

    Ok(Spawned {
        child,
        stdin: Arc::new(Mutex::new(stdin)),
    })
}

/// `first`, then whatever PYTHONPATH already held.
fn python_path(first: &str, existing: Option<std::ffi::OsString>) -> std::ffi::OsString {
    let mut paths = vec![std::path::PathBuf::from(first)];
    if let Some(existing) = existing {
        paths.extend(std::env::split_paths(&existing));
    }
    // A folder name containing the separator cannot be joined; fall back to
    // the one folder SPAWN needs.
    std::env::join_paths(paths).unwrap_or_else(|_| first.into())
}

/// Drive the child to completion: forward stdout and stderr, honour a kill
/// request, and finish with an `Exit` event. Consumes the child.
pub async fn run(
    spawned: Spawned,
    mut kill: oneshot::Receiver<()>,
    flow: Flow,
    on_event: Channel<ProcEvent>,
) {
    let Spawned { mut child, stdin } = spawned;
    // Read now: tokio forgets the pid once the child has been reaped.
    let pid = child.id();
    let _ = on_event.send(ProcEvent::Started { pid });

    // Both pipes feed one ordered queue so the channel sees a single writer.
    let (tx, rx) = mpsc::channel::<ProcEvent>(256);
    // Counts pipe reads and forwarded batches, to tell "still draining" from
    // "nothing is moving" once the child has exited.
    let progress = Arc::new(AtomicU64::new(0));

    let mut pumps: Vec<JoinHandle<()>> = Vec::new();
    if let Some(stdout) = child.stdout.take() {
        pumps.push(tokio::spawn(pump(
            stdout,
            tx.clone(),
            Arc::clone(&progress),
            |text| ProcEvent::Stdout { text },
        )));
    }
    if let Some(stderr) = child.stderr.take() {
        pumps.push(tokio::spawn(pump(
            stderr,
            tx.clone(),
            Arc::clone(&progress),
            |text| ProcEvent::Stderr { text },
        )));
    }
    drop(tx);

    // Forward concurrently with waiting on the child: output must reach the
    // frontend while the program runs, not after it exits, and the pumps
    // would block once the queue filled if nobody drained it.
    let mut forwarder = tokio::spawn(forward(
        rx,
        on_event.clone(),
        flow.clone(),
        Arc::clone(&progress),
    ));

    let mut killed = false;
    let status = tokio::select! {
        status = child.wait() => status,
        _ = &mut kill => {
            killed = true;
            stop(pid, &flow, &pumps).await;
            let _ = child.start_kill();
            child.wait().await
        }
    };

    // Deliver whatever the pumps still hold. The pipes normally close with
    // the child. They stay open when the program started something that
    // outlived it (subprocess.Popen, a browser): then nothing moves, and the
    // run must still be reported as over, or Run stays locked for good.
    let mut seen = progress.load(Ordering::Relaxed);
    let mut idle = 0;
    loop {
        tokio::select! {
            _ = &mut forwarder => break,
            _ = &mut kill, if !killed => {
                killed = true;
                stop(pid, &flow, &pumps).await;
            }
            _ = tokio::time::sleep(DRAIN_POLL) => {
                let now = progress.load(Ordering::Relaxed);
                if now == seen {
                    idle += 1;
                } else {
                    idle = 0;
                    seen = now;
                }
                if idle >= DRAIN_IDLE_POLLS {
                    for pump in &pumps {
                        pump.abort();
                    }
                }
            }
        }
    }
    // Make sure stdin is released even if the frontend never closed it.
    stdin.lock().await.take();

    let event = match status {
        Ok(status) => ProcEvent::Exit {
            code: status.code(),
            signal: unix_signal(&status),
        },
        Err(err) => {
            let _ = on_event.send(ProcEvent::Croak {
                message: format!("waiting for process: {err}"),
            });
            // The frontend ends a run on `Exit` only; without one the Run
            // button would stay a dead Stop button.
            ProcEvent::Exit {
                code: None,
                signal: None,
            }
        }
    };
    let _ = on_event.send(event);
}

/// Stop was asked for: kill the whole tree, stop reading its pipes, and throw
/// away output that has not been sent yet (nobody wants the backlog of a
/// program they just stopped).
async fn stop(pid: Option<u32>, flow: &Flow, pumps: &[JoinHandle<()>]) {
    flow.discard.store(true, Ordering::Relaxed);
    if let Some(pid) = pid {
        // taskkill on Windows blocks briefly; keep it off the runtime.
        let _ = tokio::task::spawn_blocking(move || super::kill::kill_tree(pid)).await;
    }
    for pump in pumps {
        pump.abort();
    }
}

/// Send queued events to the frontend, merging adjacent chunks of one stream
/// and, when the run is paced, waiting for each batch to be acknowledged.
async fn forward(
    mut rx: mpsc::Receiver<ProcEvent>,
    on_event: Channel<ProcEvent>,
    flow: Flow,
    progress: Arc<AtomicU64>,
) {
    while let Some(mut event) = rx.recv().await {
        while let Ok(next) = rx.try_recv() {
            if let Some(next) = merge(&mut event, next) {
                if !deliver(&on_event, &flow, &progress, event).await {
                    return;
                }
                event = next;
            }
        }
        if !deliver(&on_event, &flow, &progress, event).await {
            return;
        }
    }
}

/// Append `next` to `event` when both are output of the same stream and the
/// result stays within one batch. Returns `next` back when it does not fit.
fn merge(event: &mut ProcEvent, next: ProcEvent) -> Option<ProcEvent> {
    match (event, next) {
        (ProcEvent::Stdout { text }, ProcEvent::Stdout { text: more })
        | (ProcEvent::Stderr { text }, ProcEvent::Stderr { text: more })
            if text.len() + more.len() <= MAX_BATCH =>
        {
            text.push_str(&more);
            None
        }
        (_, next) => Some(next),
    }
}

/// Send one event. False when the frontend is gone.
async fn deliver(
    on_event: &Channel<ProcEvent>,
    flow: &Flow,
    progress: &AtomicU64,
    event: ProcEvent,
) -> bool {
    progress.fetch_add(1, Ordering::Relaxed);
    if flow.discard.load(Ordering::Relaxed) {
        return true;
    }
    let is_output = matches!(event, ProcEvent::Stdout { .. } | ProcEvent::Stderr { .. });
    if on_event.send(event).is_err() {
        return false;
    }
    if flow.paced && is_output {
        let _ = tokio::time::timeout(ACK_TIMEOUT, flow.ack.notified()).await;
    }
    true
}

async fn pump<R>(
    mut reader: R,
    tx: mpsc::Sender<ProcEvent>,
    progress: Arc<AtomicU64>,
    wrap: fn(String) -> ProcEvent,
) where
    R: tokio::io::AsyncRead + Unpin,
{
    let mut decoder = Utf8Stream::new();
    let mut buf = vec![0u8; READ_CHUNK];
    loop {
        match reader.read(&mut buf).await {
            Ok(0) => break,
            Ok(n) => {
                progress.fetch_add(1, Ordering::Relaxed);
                let text = decoder.push(&buf[..n]);
                if !text.is_empty() && tx.send(wrap(text)).await.is_err() {
                    break;
                }
            }
            Err(err) => {
                let _ = tx
                    .send(ProcEvent::Croak {
                        message: format!("reading process output: {err}"),
                    })
                    .await;
                break;
            }
        }
    }
    let rest = decoder.finish();
    if !rest.is_empty() {
        let _ = tx.send(wrap(rest)).await;
    }
}

#[cfg(unix)]
fn unix_signal(status: &std::process::ExitStatus) -> Option<i32> {
    use std::os::unix::process::ExitStatusExt;
    status.signal()
}

#[cfg(not(unix))]
fn unix_signal(_status: &std::process::ExitStatus) -> Option<i32> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn out(text: &str) -> ProcEvent {
        ProcEvent::Stdout { text: text.into() }
    }
    fn err(text: &str) -> ProcEvent {
        ProcEvent::Stderr { text: text.into() }
    }

    #[test]
    fn python_path_puts_spawns_folder_first_and_keeps_the_rest() {
        let sep = if cfg!(windows) { ";" } else { ":" };
        let joined = python_path("/cache/run", Some(format!("/a{sep}/b").into()));
        assert_eq!(
            joined,
            std::ffi::OsString::from(format!("/cache/run{sep}/a{sep}/b"))
        );
        assert_eq!(
            python_path("/cache/run", None),
            std::ffi::OsString::from("/cache/run")
        );
    }

    #[test]
    fn adjacent_chunks_of_one_stream_merge() {
        let mut event = out("a");
        assert!(merge(&mut event, out("b")).is_none());
        assert!(matches!(event, ProcEvent::Stdout { ref text } if text == "ab"));
    }

    #[test]
    fn streams_never_merge_into_each_other() {
        let mut event = out("a");
        let back = merge(&mut event, err("b"));
        assert!(matches!(back, Some(ProcEvent::Stderr { ref text }) if text == "b"));
        assert!(matches!(event, ProcEvent::Stdout { ref text } if text == "a"));
    }

    #[test]
    fn a_batch_stops_growing_at_the_cap() {
        let mut event = out(&"x".repeat(MAX_BATCH));
        assert!(merge(&mut event, out("y")).is_some());
    }

    #[test]
    fn an_exit_is_never_merged_away() {
        let mut event = out("a");
        let exit = ProcEvent::Exit {
            code: Some(0),
            signal: None,
        };
        assert!(matches!(
            merge(&mut event, exit),
            Some(ProcEvent::Exit { .. })
        ));
    }
}
