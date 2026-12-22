mod devices;
mod run;
mod stream;

use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use tauri::ipc::Channel;
use tauri::Manager;

use crate::modules::proc::capture;
use crate::modules::workspace::{authorize_spawn_cwd, WorkspaceEnv, WorkspaceRegistry};

pub use devices::IosDevice;
pub use run::{IosRunEvent, IosRunPhase};

const XCRUN: &str = "/usr/bin/xcrun";
const QUICK: Duration = Duration::from_secs(20);
const SLOW: Duration = Duration::from_secs(5 * 60);
const BUILD: Duration = Duration::from_secs(30 * 60);
const STDOUT_CAP: usize = 8 * 1024 * 1024;
const STDERR_CAP: usize = 1024 * 1024;
/// Output kept to explain a failure; the page keeps its own log.
const TAIL_BYTES: usize = 512 * 1024;
/// A launch that ends this soon with an error never got the app going.
const LAUNCH_FAILURE: Duration = Duration::from_secs(5);

fn command(program: &str, args: &[&str]) -> Command {
    let mut cmd = Command::new(program);
    cmd.args(args)
        // A dev build inherits these from cargo, and xcodebuild reads them as settings.
        .env_remove("SDKROOT")
        .env_remove("MACOSX_DEPLOYMENT_TARGET");
    cmd
}

fn tool(
    program: &str,
    args: &[&str],
    timeout: Duration,
    cancelled: Option<&dyn Fn() -> bool>,
) -> Result<Vec<u8>, String> {
    let mut cmd = command(program, args);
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
        return Err(format!("{} timed out", args.first().unwrap_or(&program)));
    }
    if output.exit_code != Some(0) || output.stdout_truncated {
        let text = [output.stdout, output.stderr].join(&b'\n');
        return Err(run::error_summary(&String::from_utf8_lossy(&text)));
    }
    Ok(output.stdout)
}

fn xcrun(args: &[&str], timeout: Duration) -> Result<Vec<u8>, String> {
    tool(XCRUN, args, timeout, None)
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
    scheme: Option<String>,
}

fn stem(path: &str) -> &str {
    Path::new(path)
        .file_stem()
        .and_then(|stem| stem.to_str())
        .unwrap_or_default()
}

/// Runs xcrun, forwarding its output. `Ok(false)` means it was ended early.
fn streamed(
    session: &stream::Session,
    mut cmd: Command,
    timeout: Option<Duration>,
    failed: impl Fn() -> bool,
    emit: &impl Fn(IosRunEvent),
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
        emit(IosRunEvent::Output { text });
    })
    .map_err(|e| e.to_string())?;
    match status {
        Some(status) if !status.success() && failed() => Err(run::error_summary(&tail)),
        status => Ok(status.is_some()),
    }
}

fn run_app(
    session: &stream::Session,
    target: &Target,
    emit: impl Fn(IosRunEvent),
) -> Result<(), String> {
    let Target {
        container,
        project,
        udid,
        simulator,
        scheme,
    } = target;
    let phase = |phase| emit(IosRunEvent::Phase { phase });
    let note = |text: &str| {
        emit(IosRunEvent::Output {
            text: format!("\n{text}\n"),
        })
    };
    let stopped = || session.stopped();
    let step = |args: &[&str]| tool(XCRUN, args, SLOW, Some(&stopped));
    phase(IosRunPhase::Building);
    let listing = step(&["xcodebuild", "-list", "-json", "-project", project])?;
    let scheme = run::pick_scheme(&listing, stem(container), scheme.as_deref())?;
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
    note(&format!("Building scheme {scheme}"));
    let build = command(XCRUN, &[&base[..], &["build"]].concat());
    if !streamed(session, build, Some(BUILD), || true, &emit)? {
        return Ok(());
    }
    let settings = step(&[&base[..], &["-showBuildSettings", "-json"]].concat())?;
    let app = run::built_app(&settings)?;

    phase(IosRunPhase::Launching);
    note("Installing");
    let launch: &[&str] = if *simulator {
        step(&["simctl", "bootstatus", udid, "-b"])?;
        tool("/usr/bin/open", &["-a", "Simulator"], QUICK, Some(&stopped))?;
        step(&["simctl", "install", udid, &app.path])?;
        &[
            "simctl",
            "launch",
            "--console-pty",
            "--terminate-running-process",
            udid,
            &app.bundle_id,
        ]
    } else {
        step(&[
            "devicectl",
            "device",
            "install",
            "app",
            "--device",
            udid,
            &app.path,
        ])?;
        &[
            "devicectl",
            "device",
            "process",
            "launch",
            "--device",
            udid,
            "--console",
            "--terminate-existing",
            &app.bundle_id,
        ]
    };
    let mut launch = command(XCRUN, launch);
    // Makes os_log and NSLog print to the console, as they do under Xcode.
    launch
        .env("SIMCTL_CHILD_OS_ACTIVITY_DT_MODE", "enable")
        .env("DEVICECTL_CHILD_OS_ACTIVITY_DT_MODE", "enable");
    note("Launching");
    phase(IosRunPhase::Running);
    let started = Instant::now();
    let quickly = move || started.elapsed() < LAUNCH_FAILURE;
    if streamed(session, launch, None, quickly, &emit)? {
        note("The app exited");
    } else if *simulator {
        // Ending the console leaves the app open. This fails if it already quit.
        let _ = xcrun(&["simctl", "terminate", udid, &app.bundle_id], QUICK);
    }
    Ok(())
}

/// Ends every build and console still attached, when the app quits.
pub fn stop_all() {
    stream::kill_all();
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
pub async fn ios_schemes(
    app: tauri::AppHandle,
    container: String,
    project: String,
) -> Result<Vec<String>, String> {
    if !cfg!(target_os = "macos") {
        return Ok(Vec::new());
    }
    tauri::async_runtime::spawn_blocking(move || {
        authorize(&app.state::<WorkspaceRegistry>(), [&container, &project])?;
        let listing = xcrun(
            &["xcodebuild", "-list", "-json", "-project", &project],
            SLOW,
        )?;
        run::schemes(&listing, stem(&container))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
#[specta::specta]
pub async fn ios_run(
    app: tauri::AppHandle,
    window: tauri::Window,
    container: String,
    project: String,
    udid: String,
    simulator: bool,
    scheme: Option<String>,
    on_event: Channel<IosRunEvent>,
) -> Result<(), String> {
    if !cfg!(target_os = "macos") {
        return Err("Running iOS apps needs macOS".to_owned());
    }
    let session = stream::begin(window.label());
    tauri::async_runtime::spawn_blocking(move || {
        authorize(&app.state::<WorkspaceRegistry>(), [&container, &project])?;
        let target = Target {
            container,
            project,
            udid,
            simulator,
            scheme,
        };
        let result = run_app(&session, &target, |event| {
            // A closed window only loses the log; the run carries on.
            let _ = on_event.send(event);
        });
        // A stopped step fails, which is not a failed run.
        result.or_else(|error| {
            if session.stopped() {
                Ok(())
            } else {
                Err(error)
            }
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
#[specta::specta]
pub fn ios_stop(window: tauri::Window) {
    stream::stop(window.label());
}
