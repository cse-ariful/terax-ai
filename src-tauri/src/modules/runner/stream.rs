//! Runs that can be stopped, and children whose output is forwarded live.

use std::io::{self, Read};
use std::path::PathBuf;
use std::process::{Command, ExitStatus, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex, MutexGuard, Weak};
use std::thread;
use std::time::{Duration, Instant};

use crate::modules::proc::group::ProcessGroup;

const FLUSH: Duration = Duration::from_millis(100);
const DRAIN_GRACE: Duration = Duration::from_millis(750);
/// How long a stopped child gets before it is killed.
const STOP_GRACE: Duration = Duration::from_millis(if cfg!(test) { 500 } else { 5000 });
const BATCH_BYTES: usize = 64 * 1024;
const READER_STACK: usize = 128 * 1024;

/// One run of a window, which Stop, a newer run or quitting can end.
#[derive(Default)]
pub struct Session {
    stopped: AtomicBool,
    child: Mutex<Weak<ProcessGroup>>,
    /// Where a tool that takes reload signals writes its process id.
    pid_file: Mutex<Option<PathBuf>>,
}

impl Session {
    pub fn stopped(&self) -> bool {
        self.stopped.load(Ordering::SeqCst)
    }

    fn stop(&self) {
        self.stopped.store(true, Ordering::SeqCst);
    }

    pub fn set_pid_file(&self, path: PathBuf) {
        *lock(&self.pid_file) = Some(path);
    }
}

static SESSIONS: Mutex<Vec<(String, Arc<Session>)>> = Mutex::new(Vec::new());

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

/// Starts a run for a window, stopping the one it had.
pub fn begin(owner: &str) -> Arc<Session> {
    let session = Arc::<Session>::default();
    let mut sessions = lock(&SESSIONS);
    sessions.retain(|(label, previous)| {
        if label != owner {
            return true;
        }
        previous.stop();
        false
    });
    sessions.push((owner.to_owned(), session.clone()));
    session
}

pub fn stop(owner: &str) {
    lock(&SESSIONS)
        .iter()
        .filter(|(label, _)| label == owner)
        .for_each(|(_, session)| session.stop());
}

/// Stops every run whose owner starts with `prefix`.
pub fn stop_prefixed(prefix: &str) {
    lock(&SESSIONS)
        .iter()
        .filter(|(label, _)| label.starts_with(prefix))
        .for_each(|(_, session)| session.stop());
}

/// Signals a window's run to hot reload, or to restart the app.
pub fn reload(owner: &str, restart: bool) -> Result<(), String> {
    let pid = lock(&SESSIONS)
        .iter()
        .find(|(label, session)| label == owner && !session.stopped())
        .and_then(|(_, session)| lock(&session.pid_file).clone())
        .and_then(|path| std::fs::read_to_string(path).ok())
        .and_then(|text| text.trim().parse::<i32>().ok())
        // 0 and 1 would signal far more than the run.
        .filter(|pid| *pid > 1)
        .ok_or_else(|| "The app is not ready to reload".to_owned())?;
    signal_reload(pid, restart)
}

#[cfg(unix)]
fn signal_reload(pid: i32, restart: bool) -> Result<(), String> {
    let signal = if restart {
        libc::SIGUSR2
    } else {
        libc::SIGUSR1
    };
    // SAFETY: kill takes no pointers.
    if unsafe { libc::kill(pid, signal) } == 0 {
        Ok(())
    } else {
        Err(io::Error::last_os_error().to_string())
    }
}

#[cfg(not(unix))]
fn signal_reload(_pid: i32, _restart: bool) -> Result<(), String> {
    Err("Reloading is not supported on this system".to_owned())
}

/// Quitting leaves no time to ask nicely.
pub fn kill_all() {
    for (_, session) in lock(&SESSIONS).iter() {
        session.stop();
        if let Some(group) = lock(&session.child).upgrade() {
            group.kill();
        }
    }
}

/// Whole lines only, so batches never split one; `all` takes the unfinished tail.
fn take_text(pending: &mut Vec<u8>, all: bool) -> Option<String> {
    let end = if all || pending.len() >= BATCH_BYTES {
        pending.len()
    } else {
        pending.iter().rposition(|&byte| byte == b'\n')? + 1
    };
    if end == 0 {
        return None;
    }
    let text = String::from_utf8_lossy(&pending[..end]).replace('\r', "");
    pending.drain(..end);
    Some(text)
}

fn pump(
    mut pipe: impl Read + Send + 'static,
    index: usize,
    sender: mpsc::SyncSender<(usize, Vec<u8>)>,
) -> io::Result<()> {
    thread::Builder::new()
        .name("terax-run-out".into())
        .stack_size(READER_STACK)
        .spawn(move || {
            let mut buffer = [0u8; 8192];
            while let Ok(read @ 1..) = pipe.read(&mut buffer) {
                if sender.send((index, buffer[..read].to_vec())).is_err() {
                    break;
                }
            }
        })
        .map(|_| ())
}

fn exited(group: &ProcessGroup) -> io::Result<bool> {
    #[cfg(unix)]
    {
        group.has_exited(false)
    }
    #[cfg(windows)]
    {
        Ok(group.child.try_wait()?.is_some())
    }
}

/// Blocks until the child ends. `None` means the session was stopped.
pub fn run(
    session: &Session,
    cmd: &mut Command,
    timeout: Option<Duration>,
    mut output: impl FnMut(String),
) -> io::Result<Option<ExitStatus>> {
    if session.stopped() {
        return Ok(None);
    }
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let group = Arc::new(ProcessGroup::spawn(cmd)?);
    *lock(&session.child) = Arc::downgrade(&group);
    let fail = |error| {
        let _ = group.finish();
        error
    };

    let (sender, received) = mpsc::sync_channel(64);
    let stdout = group
        .child
        .take_stdout()
        .ok_or_else(|| fail(io::Error::other("no stdout pipe")))?;
    let stderr = group
        .child
        .take_stderr()
        .ok_or_else(|| fail(io::Error::other("no stderr pipe")))?;
    pump(stdout, 0, sender.clone()).map_err(fail)?;
    pump(stderr, 1, sender).map_err(fail)?;

    let deadline = timeout.map(|timeout| Instant::now() + timeout);
    let mut pending = [Vec::new(), Vec::new()];
    let mut flushed = Instant::now();
    let mut drain_until = None;
    let mut open = true;
    let mut kill_at = None;
    loop {
        if session.stopped() {
            match kill_at {
                None => {
                    group.terminate();
                    kill_at = Some(Instant::now() + STOP_GRACE);
                }
                Some(at) if Instant::now() >= at => group.kill(),
                Some(_) => {}
            }
        }
        if open {
            match received.recv_timeout(FLUSH) {
                Ok((index, bytes)) => pending[index].extend(bytes),
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => open = false,
            }
        } else {
            thread::sleep(FLUSH);
        }
        let due = flushed.elapsed() >= FLUSH;
        for stream in &mut pending {
            if due || stream.len() >= BATCH_BYTES {
                if let Some(text) = take_text(stream, false) {
                    output(text);
                }
            }
        }
        if due {
            flushed = Instant::now();
        }
        if drain_until.is_none() && exited(&group).map_err(fail)? {
            drain_until = Some(Instant::now() + DRAIN_GRACE);
        }
        // A surviving grandchild may hold the pipes open, so the drain is bounded.
        if drain_until.is_some_and(|until| !open || Instant::now() >= until) {
            break;
        }
        if deadline.is_some_and(|deadline| Instant::now() >= deadline) {
            return Err(fail(io::Error::new(io::ErrorKind::TimedOut, "timed out")));
        }
    }
    for (index, bytes) in received.try_iter() {
        pending[index].extend(bytes);
    }
    for stream in &mut pending {
        if let Some(text) = take_text(stream, true) {
            output(text);
        }
    }
    let status = group.finish()?;
    Ok((!session.stopped()).then_some(status))
}

#[cfg(all(test, unix))]
#[path = "tests/stream.rs"]
mod tests;
