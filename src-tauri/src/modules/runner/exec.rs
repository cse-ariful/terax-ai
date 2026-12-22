//! Commands whose output is either read back or forwarded while they run.

use std::process::{Command, Stdio};
use std::time::Duration;

use super::{stream, RunEvent};
use crate::modules::proc::capture;

pub const QUICK: Duration = Duration::from_secs(20);
pub const SLOW: Duration = Duration::from_secs(5 * 60);
pub const BUILD: Duration = Duration::from_secs(30 * 60);
const ERROR_LINES: usize = 5;
const STDOUT_CAP: usize = 8 * 1024 * 1024;
const STDERR_CAP: usize = 1024 * 1024;
/// Output kept to explain a failure; the page keeps its own log.
const TAIL_BYTES: usize = 512 * 1024;

/// The standard output of a command that must succeed. `name` labels a timeout.
pub fn output(
    mut cmd: Command,
    name: &str,
    timeout: Duration,
    cancelled: Option<&dyn Fn() -> bool>,
) -> Result<Vec<u8>, String> {
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let limits = capture::Limits {
        stdout: STDOUT_CAP,
        stderr: STDERR_CAP,
        stop_on_stdout_cap: false,
    };
    let output = capture::run_with_cancellation(&mut cmd, timeout, limits, None, cancelled)
        .map_err(|e| e.to_string())?;
    if output.timed_out {
        return Err(format!("{name} timed out"));
    }
    if output.exit_code != Some(0) || output.stdout_truncated {
        let text = [output.stdout, output.stderr].join(&b'\n');
        return Err(error_summary(&String::from_utf8_lossy(&text)));
    }
    Ok(output.stdout)
}

/// Runs a command, forwarding its output. `Ok(false)` means it was ended early.
pub fn streamed(
    session: &stream::Session,
    mut cmd: Command,
    timeout: Option<Duration>,
    failed: impl Fn() -> bool,
    emit: &dyn Fn(RunEvent),
) -> Result<bool, String> {
    let mut tail = String::new();
    let status = stream::run(session, &mut cmd, timeout, |text| {
        tail.push_str(&text);
        if tail.len() > 2 * TAIL_BYTES {
            let mut start = tail.len() - TAIL_BYTES;
            while !tail.is_char_boundary(start) {
                start += 1;
            }
            tail.drain(..start);
        }
        emit(RunEvent::Output { text });
    })
    .map_err(|e| e.to_string())?;
    match status {
        Some(status) if !status.success() && failed() => Err(error_summary(&tail)),
        status => Ok(status.is_some()),
    }
}

/// The lines that explain a failure: compiler errors if any, else the tail.
pub fn error_summary(output: &str) -> String {
    let lines: Vec<&str> = output
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .collect();
    let mut chosen: Vec<&str> = lines
        .iter()
        .copied()
        // Kotlin marks its errors with `e:`.
        // Dart writes `Error:` after the position.
        .filter(|line| {
            line.contains("error:") || line.contains(": Error:") || line.starts_with("e: ")
        })
        .collect();
    chosen.dedup();
    if chosen.is_empty() {
        chosen = match lines.iter().position(|line| *line == "* What went wrong:") {
            Some(at) => lines[at + 1..]
                .iter()
                .copied()
                .take_while(|line| !line.starts_with("* "))
                .collect(),
            None => lines[lines.len().saturating_sub(ERROR_LINES)..].to_vec(),
        };
    }
    chosen.truncate(ERROR_LINES);
    chosen.join("\n")
}

#[cfg(test)]
#[path = "tests/exec.rs"]
mod tests;
