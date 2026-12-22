//! `flutter run`, which builds, installs, follows the log and hot reloads.

mod parse;

use std::cell::Cell;
use std::path::{Path, PathBuf};
use std::process::Command;

use super::android::{self, Android, Sdk};
use super::exec::streamed;
use super::ios::{self, Ios};
use super::stream::Session;
use super::{RunDevice, RunEvent, RunPhase, RunProject, RunRequest, Runner};
use crate::modules::lsp::env::server_env_overlay;

pub struct Flutter;

impl Runner for Flutter {
    fn supported(&self) -> Result<(), &'static str> {
        if cfg!(target_os = "macos") {
            Ok(())
        } else {
            Err("Running Flutter apps is only supported on macOS")
        }
    }

    fn check_path(&self, path: &str) -> Result<(), String> {
        if Path::new(path).join("pubspec.yaml").is_file() {
            Ok(())
        } else {
            Err(format!("not a Flutter project: {path}"))
        }
    }

    fn devices(&self) -> Result<Vec<RunDevice>, String> {
        std::thread::scope(|scope| {
            let ios = scope.spawn(|| Ios.devices());
            let android = Android.devices();
            let ios = ios
                .join()
                .unwrap_or_else(|_| Err("listing iOS devices failed".to_owned()));
            Ok(parse::devices(ios, android, has_chrome()))
        })
    }

    fn targets(&self, project: &RunProject) -> Result<Vec<String>, String> {
        Ok(targets(Path::new(&project.path))?
            .into_iter()
            .map(|target| target.label)
            .collect())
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

/// Reads files only, never the project's build scripts.
fn targets(root: &Path) -> Result<Vec<parse::Target>, String> {
    let entries = std::fs::read_dir(root.join("lib"))
        .map_err(|e| format!("Could not read lib/: {e}"))?
        .flatten()
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter(|name| parse::is_entry(name))
        .collect();
    let found = parse::targets(entries, &flavors(root));
    if found.is_empty() {
        return Err("There is no entry point to run, such as lib/main.dart".to_owned());
    }
    Ok(found)
}

/// Android's product flavors, or else the iOS schemes besides `Runner`.
fn flavors(root: &Path) -> Vec<String> {
    let android = ["android/app/build.gradle", "android/app/build.gradle.kts"]
        .iter()
        .find_map(|file| std::fs::read_to_string(root.join(file)).ok())
        .map(|build| parse::flavors(&build))
        .unwrap_or_default();
    if !android.is_empty() {
        return android;
    }
    let schemes = root.join("ios/Runner.xcodeproj/xcshareddata/xcschemes");
    let mut ios: Vec<String> = std::fs::read_dir(schemes)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            let scheme = name.strip_suffix(".xcscheme")?;
            (scheme != "Runner").then(|| scheme.to_owned())
        })
        .collect();
    ios.sort();
    ios
}

fn has_chrome() -> bool {
    const APP: &str = "Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
    android::var("CHROME_EXECUTABLE").is_some_and(|path| Path::new(&path).is_file())
        || Path::new("/").join(APP).is_file()
        || android::var("HOME").is_some_and(|home| Path::new(&home).join(APP).is_file())
}

/// Web builds take no flavor, and macOS only one it has a scheme for.
fn takes_flavor(root: &Path, platform: &str, flavor: &str) -> bool {
    match platform {
        "web" => false,
        "macos" => std::fs::read_dir(root.join("macos/Runner.xcodeproj/xcshareddata/xcschemes"))
            .into_iter()
            .flatten()
            .flatten()
            .any(|entry| {
                let name = entry.file_name().to_string_lossy().to_lowercase();
                name == format!("{}.xcscheme", flavor.to_lowercase())
            }),
        _ => true,
    }
}

/// The project's own FVM version, else the one a terminal would find.
fn flutter(root: &Path) -> Result<PathBuf, String> {
    let pinned = root.join(".fvm/flutter_sdk/bin/flutter");
    if pinned.is_file() {
        return Ok(pinned);
    }
    let installed =
        android::var("PATH").and_then(|path| which::which_in("flutter", Some(path), root).ok());
    let usual = || {
        let home = PathBuf::from(android::var("HOME")?);
        ["fvm/default/bin/flutter", "flutter/bin/flutter"]
            .iter()
            .map(|tail| home.join(tail))
            .find(|path| path.is_file())
    };
    installed
        .or_else(usual)
        .ok_or_else(|| "Flutter not found. Install it or add it to your PATH".to_owned())
}

fn run_app(session: &Session, request: &RunRequest, emit: &dyn Fn(RunEvent)) -> Result<(), String> {
    let RunRequest {
        project,
        device,
        is_virtual,
        target,
    } = request;
    let root = Path::new(&project.path);
    let phase = |phase| emit(RunEvent::Phase { phase });
    let note = |text: &str| {
        emit(RunEvent::Output {
            text: format!("\n{text}\n"),
        })
    };
    let stopped = || session.stopped();

    let mut all = targets(root)?;
    let at = target
        .as_ref()
        .and_then(|chosen| all.iter().position(|t| &t.label == chosen));
    let target = all.swap_remove(at.unwrap_or(0));
    let (platform, id) = device
        .split_once(':')
        .ok_or_else(|| format!("unknown device: {device}"))?;
    if !root.join(platform).is_dir() {
        return Err(format!("This project has no {platform}/ folder"));
    }

    phase(RunPhase::Building);
    let mut sdk_root = None;
    let id = match platform {
        "ios" => {
            if *is_virtual {
                ios::boot_simulator(id, &stopped)?;
            }
            id.to_owned()
        }
        "android" => {
            let sdk = Sdk::find()?;
            sdk_root = Some(sdk.root.clone());
            if *is_virtual {
                android::emulator_serial(&sdk, id, session, &note)?
            } else {
                id.to_owned()
            }
        }
        // This Mac and Chrome need no preparing.
        "macos" | "web" => id.to_owned(),
        _ => return Err(format!("unknown device: {device}")),
    };

    // Flutter writes its pid here once it can take reload signals.
    let scratch = tempfile::tempdir().map_err(|e| e.to_string())?;
    let pid_file = scratch.path().join("flutter.pid");
    let mut cmd = Command::new(flutter(root)?);
    cmd.args(["run", "-d", &id, "-t", &format!("lib/{}", target.entry)])
        .arg("--pid-file")
        .arg(&pid_file)
        .current_dir(root)
        // An app opened from the Finder lacks the shell's PATH.
        .envs(server_env_overlay())
        // A dev build inherits these from cargo, and xcodebuild reads them.
        .env_remove("SDKROOT")
        .env_remove("MACOSX_DEPLOYMENT_TARGET");
    if let Some(flavor) = target
        .flavor
        .as_ref()
        .filter(|flavor| takes_flavor(root, platform, flavor))
    {
        cmd.args(["--flavor", flavor]);
    }
    if let Some(sdk) = sdk_root {
        cmd.env("ANDROID_HOME", sdk);
    }
    session.set_pid_file(pid_file);
    note(&format!("Running {}", target.label));

    let launching = Cell::new(false);
    let running = Cell::new(false);
    let follow = |event: RunEvent| {
        let RunEvent::Output { text } = &event else {
            return emit(event);
        };
        let ready = !running.get() && text.contains("Flutter run key commands");
        if !running.get()
            && !launching.get()
            && (text.contains("Installing ") || text.contains("Syncing files"))
        {
            launching.set(true);
            phase(RunPhase::Launching);
        }
        emit(event);
        if ready {
            running.set(true);
            phase(RunPhase::Running);
        }
    };
    // Stopping asks Flutter to quit, and it closes the app as it goes.
    if streamed(session, cmd, None, || !running.get(), &follow)? {
        note("The app exited");
    }
    Ok(())
}
