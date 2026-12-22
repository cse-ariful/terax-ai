mod devices;
mod run;

use std::path::Path;
use std::process::{Command, Stdio};
use std::time::Duration;

use tauri::Manager;
use tauri::ipc::Channel;

use crate::modules::proc::capture;
use crate::modules::workspace::{WorkspaceEnv, WorkspaceRegistry, authorize_spawn_cwd};

pub use devices::IosDevice;
pub use run::IosRunPhase;

const XCRUN: &str = "/usr/bin/xcrun";
const QUICK: Duration = Duration::from_secs(20);
const SLOW: Duration = Duration::from_secs(5 * 60);
const BUILD: Duration = Duration::from_secs(30 * 60);
const STDOUT_CAP: usize = 8 * 1024 * 1024;
const STDERR_CAP: usize = 1024 * 1024;

fn tool(program: &str, args: &[&str], timeout: Duration) -> Result<Vec<u8>, String> {
    let mut cmd = Command::new(program);
    cmd.args(args)
        // A dev build inherits these from cargo, and xcodebuild reads them as settings.
        .env_remove("SDKROOT")
        .env_remove("MACOSX_DEPLOYMENT_TARGET")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let limits = capture::Limits {
        stdout: STDOUT_CAP,
        stderr: STDERR_CAP,
        stop_on_stdout_cap: false,
    };
    let output = capture::run(&mut cmd, timeout, limits).map_err(|e| e.to_string())?;
    if output.timed_out {
        return Err(format!("{} timed out", args.first().unwrap_or(&program)));
    }
    if output.exit_code != Some(0) || output.stdout_truncated {
        let text = [output.stdout, output.stderr].join(&b'\n');
        return Err(run::error_summary(&String::from_utf8_lossy(&text)));
    }
    Ok(output.stdout)
}

fn xcrun(args: &[&str], timeout: Duration) -> Result<Vec<u8>, String> {
    tool(XCRUN, args, timeout)
}

fn list_devices() -> Result<Vec<IosDevice>, String> {
    std::thread::scope(|scope| {
        let physical = scope.spawn(|| {
            xcrun(
                &[
                    "devicectl",
                    "list",
                    "devices",
                    "--quiet",
                    "--timeout",
                    "10",
                    "--json-output",
                    "-",
                ],
                QUICK,
            )
            .and_then(|json| devices::physical(&json))
        });
        let simulators = xcrun(&["simctl", "list", "devices", "available", "--json"], QUICK)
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

struct Target {
    /// The workspace or project to build.
    container: String,
    /// The iOS project, whose own schemes leave out dependencies such as Pods.
    project: String,
    udid: String,
    simulator: bool,
}

fn run_app(target: &Target, phase: impl Fn(IosRunPhase)) -> Result<(), String> {
    let Target {
        container,
        project,
        udid,
        simulator,
    } = target;
    phase(IosRunPhase::Building);
    let name = Path::new(container)
        .file_stem()
        .and_then(|stem| stem.to_str())
        .unwrap_or_default();
    let listing = xcrun(&["xcodebuild", "-list", "-json", "-project", project], SLOW)?;
    let scheme = run::pick_scheme(&listing, name)?;
    let kind = if container.ends_with(".xcworkspace") {
        "-workspace"
    } else {
        "-project"
    };
    let destination = format!("id={udid}");
    let base = [
        "xcodebuild",
        kind,
        container,
        "-scheme",
        &scheme,
        "-configuration",
        "Debug",
        "-destination",
        &destination,
    ];
    xcrun(&[&base[..], &["-quiet", "build"]].concat(), BUILD)?;
    let settings = xcrun(
        &[&base[..], &["-showBuildSettings", "-json"]].concat(),
        SLOW,
    )?;
    let app = run::built_app(&settings)?;

    phase(IosRunPhase::Launching);
    if *simulator {
        xcrun(&["simctl", "bootstatus", udid, "-b"], SLOW)?;
        tool("/usr/bin/open", &["-a", "Simulator"], QUICK)?;
        xcrun(&["simctl", "install", udid, &app.path], SLOW)?;
        xcrun(
            &[
                "simctl",
                "launch",
                "--terminate-running-process",
                udid,
                &app.bundle_id,
            ],
            SLOW,
        )?;
    } else {
        xcrun(
            &[
                "devicectl",
                "device",
                "install",
                "app",
                "--device",
                udid,
                &app.path,
            ],
            SLOW,
        )?;
        xcrun(
            &[
                "devicectl",
                "device",
                "process",
                "launch",
                "--device",
                udid,
                "--terminate-existing",
                &app.bundle_id,
            ],
            SLOW,
        )?;
    }
    Ok(())
}

/// Building runs the project's scripts, so both paths must be in the workspace.
fn authorize(registry: &WorkspaceRegistry, paths: [&str; 2]) -> Result<(), String> {
    for path in paths {
        if !(path.ends_with(".xcodeproj") || path.ends_with(".xcworkspace")) {
            return Err(format!("not an Xcode project: {path}"));
        }
        authorize_spawn_cwd(registry, Some(path), &WorkspaceEnv::Local)?;
    }
    Ok(())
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

#[tauri::command]
#[specta::specta]
pub async fn ios_run(
    app: tauri::AppHandle,
    container: String,
    project: String,
    udid: String,
    simulator: bool,
    on_phase: Channel<IosRunPhase>,
) -> Result<(), String> {
    if !cfg!(target_os = "macos") {
        return Err("Running iOS apps needs macOS".to_owned());
    }
    tauri::async_runtime::spawn_blocking(move || {
        authorize(&app.state::<WorkspaceRegistry>(), [&container, &project])?;
        let target = Target {
            container,
            project,
            udid,
            simulator,
        };
        run_app(&target, |phase| {
            // A closed window only loses the status; the run carries on.
            let _ = on_phase.send(phase);
        })
    })
    .await
    .map_err(|e| e.to_string())?
}
