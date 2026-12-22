mod devices;
mod run;

use std::path::Path;
use std::process::Command;
use std::time::{Duration, Instant};

use super::exec::{self, streamed, BUILD, QUICK, SLOW};
use super::stream::Session;
use super::{RunDevice, RunEvent, RunPhase, RunProject, RunRequest, Runner};

const XCRUN: &str = "/usr/bin/xcrun";
/// A launch that ends this soon with an error never got the app going.
const LAUNCH_FAILURE: Duration = Duration::from_secs(5);

pub struct Ios;

impl Runner for Ios {
    fn supported(&self) -> Result<(), &'static str> {
        if cfg!(target_os = "macos") {
            Ok(())
        } else {
            Err("Running iOS apps needs macOS")
        }
    }

    fn check_path(&self, path: &str) -> Result<(), String> {
        if path.ends_with(".xcodeproj") || path.ends_with(".xcworkspace") {
            Ok(())
        } else {
            Err(format!("not an Xcode project: {path}"))
        }
    }

    fn devices(&self) -> Result<Vec<RunDevice>, String> {
        list_devices()
    }

    fn targets(&self, project: &RunProject) -> Result<Vec<String>, String> {
        let listing = xcrun(
            &["xcodebuild", "-list", "-json", "-project", &project.project],
            SLOW,
        )?;
        run::schemes(&listing, stem(&project.path))
    }

    fn run(
        &self,
        session: &Session,
        request: &RunRequest,
        emit: &dyn Fn(RunEvent),
    ) -> Result<(), String> {
        run_app(session, request, emit)
    }
}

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
    let name = args.first().unwrap_or(&program);
    exec::output(command(program, args), name, timeout, cancelled)
}

fn xcrun(args: &[&str], timeout: Duration) -> Result<Vec<u8>, String> {
    tool(XCRUN, args, timeout, None)
}

/// Boots the simulator if it is not already, and shows the Simulator app.
pub(super) fn boot_simulator(udid: &str, cancelled: &dyn Fn() -> bool) -> Result<(), String> {
    tool(
        XCRUN,
        &["simctl", "bootstatus", udid, "-b"],
        SLOW,
        Some(cancelled),
    )?;
    tool("/usr/bin/open", &["-a", "Simulator"], QUICK, Some(cancelled)).map(drop)
}

fn list_devices() -> Result<Vec<RunDevice>, String> {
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

fn stem(path: &str) -> &str {
    Path::new(path)
        .file_stem()
        .and_then(|stem| stem.to_str())
        .unwrap_or_default()
}

fn run_app(session: &Session, request: &RunRequest, emit: &dyn Fn(RunEvent)) -> Result<(), String> {
    let RunRequest {
        project: RunProject {
            path: container,
            project,
        },
        device: udid,
        is_virtual: simulator,
        target: scheme,
    } = request;
    let phase = |phase| emit(RunEvent::Phase { phase });
    let note = |text: &str| {
        emit(RunEvent::Output {
            text: format!("\n{text}\n"),
        })
    };
    let stopped = || session.stopped();
    let step = |args: &[&str]| tool(XCRUN, args, SLOW, Some(&stopped));
    phase(RunPhase::Building);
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
    if !streamed(session, build, Some(BUILD), || true, emit)? {
        return Ok(());
    }
    let settings = step(&[&base[..], &["-showBuildSettings", "-json"]].concat())?;
    let app = run::built_app(&settings)?;

    phase(RunPhase::Launching);
    note("Installing");
    let launch: &[&str] = if *simulator {
        boot_simulator(udid, &stopped)?;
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
    phase(RunPhase::Running);
    let started = Instant::now();
    let quickly = move || started.elapsed() < LAUNCH_FAILURE;
    if streamed(session, launch, None, quickly, emit)? {
        note("The app exited");
    } else if *simulator {
        // Ending the console leaves the app open. This fails if it already quit.
        let _ = xcrun(&["simctl", "terminate", udid, &app.bundle_id], QUICK);
    }
    Ok(())
}
