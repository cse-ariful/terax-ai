mod devices;

use std::process::{Command, Stdio};
use std::time::Duration;

use crate::modules::proc::capture;

pub use devices::IosDevice;

const XCRUN: &str = "/usr/bin/xcrun";
const TIMEOUT: Duration = Duration::from_secs(20);
const STDOUT_CAP: usize = 8 * 1024 * 1024;
const STDERR_CAP: usize = 64 * 1024;

fn xcrun(args: &[&str]) -> Result<Vec<u8>, String> {
    let mut cmd = Command::new(XCRUN);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let limits = capture::Limits {
        stdout: STDOUT_CAP,
        stderr: STDERR_CAP,
        stop_on_stdout_cap: true,
    };
    let output = capture::run(&mut cmd, TIMEOUT, limits).map_err(|e| e.to_string())?;
    if output.timed_out {
        return Err(format!("{} timed out", args[0]));
    }
    if output.exit_code != Some(0) || output.stdout_truncated {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_owned());
    }
    Ok(output.stdout)
}

fn list_devices() -> Result<Vec<IosDevice>, String> {
    std::thread::scope(|scope| {
        let physical = scope.spawn(|| {
            xcrun(&[
                "devicectl",
                "list",
                "devices",
                "--quiet",
                "--timeout",
                "10",
                "--json-output",
                "-",
            ])
            .and_then(|json| devices::physical(&json))
        });
        let simulators = xcrun(&["simctl", "list", "devices", "available", "--json"])
            .and_then(|json| devices::simulators(&json))
            .map_err(|e| format!("Xcode is required: {e}"))?;
        // Xcode before 15 has no devicectl; simulators still work.
        let mut all = match physical.join() {
            Ok(Ok(found)) => found,
            Ok(Err(error)) => {
                log::warn!("listing iOS devices failed: {error}");
                Vec::new()
            }
            Err(_) => Vec::new(),
        };
        all.extend(simulators);
        Ok(all)
    })
}

#[tauri::command]
#[specta::specta]
pub async fn ios_devices() -> Result<Vec<IosDevice>, String> {
    if !cfg!(target_os = "macos") {
        return Ok(Vec::new());
    }
    tauri::async_runtime::spawn_blocking(list_devices)
        .await
        .map_err(|e| e.to_string())?
}
