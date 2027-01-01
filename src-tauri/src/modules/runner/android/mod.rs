//! Gradle builds, installed and followed through adb.

mod parse;

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Mutex, MutexGuard};
use std::thread;
use std::time::{Duration, Instant};

use super::exec::{self, error_summary, streamed, BUILD, QUICK, SLOW};
use super::stream::Session;
use super::{RunDevice, RunEvent, RunPhase, RunProject, RunRequest, Runner};
use crate::modules::lsp::env::server_env_overlay;

const BOOT_TIMEOUT: Duration = Duration::from_secs(3 * 60);
const BOOT_POLL: Duration = Duration::from_secs(2);
const START_TIMEOUT: Duration = Duration::from_secs(10);
const START_POLL: Duration = Duration::from_millis(250);
/// An app that crashes this soon never got going.
const LAUNCH_FAILURE: Duration = Duration::from_secs(5);
/// Used when the environment names no Java.
const STUDIO_JAVA: &str = "/Applications/Android Studio.app/Contents/jbr/Contents/Home";
/// Follows one process's log until it ends. Arguments: adb, serial, pid.
const FOLLOW: &str = r#"
"$1" -s "$2" logcat -v brief --pid="$3" &
log=$!
trap 'kill $log 2>/dev/null' EXIT
while "$1" -s "$2" shell "[ -d /proc/$3 ]"; do sleep 2; done
sleep 1
"#;

/// Names a module's install tasks without creating them. The `tasks` report
/// creates every task, so one broken plugin task fails the whole list.
const LIST_TASKS: &str = r#"
allprojects {
    tasks.register("teraxInstallTasks") {
        def names = project.tasks.names.findAll { it.startsWith("install") }.toList()
        doLast { names.each { println it } }
    }
}
"#;

pub struct Android;

impl Runner for Android {
    fn supported(&self) -> Result<(), &'static str> {
        if cfg!(target_os = "macos") {
            Ok(())
        } else {
            Err("Running Android apps is only supported on macOS")
        }
    }

    fn check_path(&self, path: &str) -> Result<(), String> {
        let gradle = [
            "settings.gradle",
            "settings.gradle.kts",
            "build.gradle",
            "build.gradle.kts",
        ];
        if gradle
            .iter()
            .any(|file| Path::new(path).join(file).is_file())
        {
            Ok(())
        } else {
            Err(format!("not a Gradle project: {path}"))
        }
    }

    fn devices(&self) -> Result<Vec<RunDevice>, String> {
        let sdk = Sdk::find()?;
        let connected = sdk.connected(None)?;
        // Without the emulator package there are only physical devices.
        let avds = sdk.avds().unwrap_or_default();
        let running: Vec<(String, String)> = connected
            .iter()
            .filter(|device| device.is_emulator())
            .filter_map(|device| Some((device.serial.clone(), sdk.avd_of(&device.serial)?)))
            .collect();
        Ok(parse::devices(&connected, &avds, &running))
    }

    fn targets(&self, project: &RunProject) -> Result<Vec<String>, String> {
        variants(&Sdk::find()?, project, None)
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

pub(super) fn var(name: &str) -> Option<String> {
    server_env_overlay()
        .get(name)
        .cloned()
        .or_else(|| std::env::var(name).ok())
        .filter(|value| !value.is_empty())
}

fn text(output: Vec<u8>) -> String {
    String::from_utf8_lossy(&output).into_owned()
}

pub(super) struct Sdk {
    pub(super) root: PathBuf,
}

impl Sdk {
    pub(super) fn find() -> Result<Self, String> {
        let installed = var("HOME").map(|home| format!("{home}/Library/Android/sdk"));
        ["ANDROID_HOME", "ANDROID_SDK_ROOT"]
            .into_iter()
            .filter_map(var)
            .chain(installed)
            .map(PathBuf::from)
            .find(|root| root.join("platform-tools/adb").is_file())
            .map(|root| Self { root })
            .ok_or_else(|| {
                "Android SDK not found. Install it with Android Studio or set ANDROID_HOME"
                    .to_owned()
            })
    }

    fn adb_path(&self) -> PathBuf {
        self.root.join("platform-tools/adb")
    }

    fn emulator_path(&self) -> PathBuf {
        self.root.join("emulator/emulator")
    }

    fn adb(&self, args: &[&str], cancelled: Option<&dyn Fn() -> bool>) -> Result<String, String> {
        let mut cmd = Command::new(self.adb_path());
        cmd.args(args);
        exec::output(cmd, "adb", QUICK, cancelled).map(text)
    }

    /// The device shell joins its arguments, so callers pass only screened ones.
    fn shell(
        &self,
        serial: &str,
        args: &[&str],
        cancelled: Option<&dyn Fn() -> bool>,
    ) -> Result<String, String> {
        self.adb(&[&["-s", serial, "shell"], args].concat(), cancelled)
    }

    fn connected(
        &self,
        cancelled: Option<&dyn Fn() -> bool>,
    ) -> Result<Vec<parse::Connected>, String> {
        self.adb(&["devices", "-l"], cancelled)
            .map(|listing| parse::connected(&listing))
    }

    fn avds(&self) -> Result<Vec<String>, String> {
        let mut cmd = Command::new(self.emulator_path());
        cmd.arg("-list-avds");
        exec::output(cmd, "emulator", QUICK, None).map(|out| parse::avds(&text(out)))
    }

    fn avd_of(&self, serial: &str) -> Option<String> {
        let reply = self.adb(&["-s", serial, "emu", "avd", "name"], None).ok()?;
        parse::avds(&reply).into_iter().find(|name| name != "OK")
    }

    fn booted_serial(&self, avd: &str, cancelled: &dyn Fn() -> bool) -> Option<String> {
        let serial = self
            .connected(Some(cancelled))
            .ok()?
            .into_iter()
            .filter(|device| device.is_emulator() && device.state == "device")
            .find(|device| self.avd_of(&device.serial).as_deref() == Some(avd))?
            .serial;
        let booted = self
            .shell(&serial, &["getprop", "sys.boot_completed"], Some(cancelled))
            .ok()?;
        (booted.trim() == "1").then_some(serial)
    }
}

fn gradle(sdk: &Sdk, root: &str, args: &[&str]) -> Result<Command, String> {
    let wrapper = Path::new(root).join("gradlew");
    if !wrapper.is_file() {
        return Err("The project has no Gradle wrapper (gradlew)".to_owned());
    }
    let mut cmd = Command::new("/bin/sh");
    cmd.arg(wrapper)
        .args(args)
        .current_dir(root)
        // An app opened from the Finder lacks the shell's PATH and JAVA_HOME.
        .envs(server_env_overlay())
        .env("ANDROID_HOME", &sdk.root);
    if var("JAVA_HOME").is_none() && Path::new(STUDIO_JAVA).is_dir() {
        cmd.env("JAVA_HOME", STUDIO_JAVA);
    }
    Ok(cmd)
}

fn variants(
    sdk: &Sdk,
    project: &RunProject,
    cancelled: Option<&dyn Fn() -> bool>,
) -> Result<Vec<String>, String> {
    let task = format!(
        "{}:teraxInstallTasks",
        parse::module_path(&project.path, &project.project)?
    );
    let mut script = tempfile::Builder::new()
        .prefix("terax-")
        .suffix(".gradle")
        .tempfile()
        .map_err(|e| e.to_string())?;
    script
        .write_all(LIST_TASKS.as_bytes())
        .map_err(|e| e.to_string())?;
    let mut cmd = gradle(sdk, &project.path, &[&task, "--console=plain", "--quiet"])?;
    cmd.arg("--init-script").arg(script.path());
    let found = parse::variants(&text(exec::output(cmd, "gradle", SLOW, cancelled)?));
    if found.is_empty() {
        return Err("The app module has no installable variant".to_owned());
    }
    Ok(found)
}

/// Gradle writes the id of what it built beside the APK.
fn app_id(dir: &Path, variant: &str, depth: usize) -> Option<String> {
    if let Ok(metadata) = std::fs::read(dir.join("output-metadata.json")) {
        if let Some(id) = parse::app_id(&metadata, variant) {
            return Some(id);
        }
    }
    if depth == 0 {
        return None;
    }
    std::fs::read_dir(dir)
        .ok()?
        .flatten()
        .filter(|entry| entry.path().is_dir())
        .find_map(|entry| app_id(&entry.path(), variant, depth - 1))
}

/// Left running after the run and after Terax quits, like the iOS Simulator.
fn start_emulator(sdk: &Sdk, avd: &str) -> Result<Child, String> {
    let mut cmd = Command::new(sdk.emulator_path());
    cmd.args(["-avd", avd])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut cmd, 0);
    cmd.spawn()
        .map_err(|e| format!("Could not start {avd}: {e}"))
}

/// Emulators being started, so that two runs wanting one do not both start it.
static STARTING: Mutex<Vec<String>> = Mutex::new(Vec::new());

fn starting() -> MutexGuard<'static, Vec<String>> {
    STARTING.lock().unwrap_or_else(|e| e.into_inner())
}

/// The serial of the named emulator, started first if it is not running.
pub(super) fn emulator_serial(
    sdk: &Sdk,
    avd: &str,
    session: &Session,
    note: &dyn Fn(&str),
) -> Result<String, String> {
    let stopped = || session.stopped();
    if let Some(serial) = sdk.booted_serial(avd, &stopped) {
        return Ok(serial);
    }
    let known = sdk.avds()?;
    if !known.iter().any(|name| name == avd) {
        return Err(format!("There is no emulator named {avd}"));
    }
    let running = sdk
        .connected(Some(&stopped))?
        .iter()
        .any(|device| device.is_emulator() && sdk.avd_of(&device.serial).as_deref() == Some(avd));
    // One that is still booting only needs waiting for.
    let mut child = {
        let mut names = starting();
        if running || names.iter().any(|name| name == avd) {
            None
        } else {
            note(&format!("Starting emulator {avd}"));
            let child = start_emulator(sdk, avd)?;
            names.push(avd.to_owned());
            Some(child)
        }
    };
    let started = Instant::now();
    let result = loop {
        if stopped() {
            break Err("stopped".to_owned());
        }
        if let Some(serial) = sdk.booted_serial(avd, &stopped) {
            break Ok(serial);
        }
        if let Some(Ok(Some(_))) = child.as_mut().map(Child::try_wait) {
            break Err(format!("The emulator {avd} quit while starting"));
        }
        if started.elapsed() > BOOT_TIMEOUT {
            break Err(format!("The emulator {avd} did not finish booting"));
        }
        thread::sleep(BOOT_POLL);
    };
    if let Some(mut child) = child {
        starting().retain(|name| name != avd);
        // Reaped whenever it quits, so it does not linger as a zombie.
        thread::spawn(move || child.wait());
    }
    result
}

/// Opens the app's launcher screen and returns its process id.
fn launch(sdk: &Sdk, serial: &str, app: &str, session: &Session) -> Result<String, String> {
    let stopped = || session.stopped();
    let shell = |args: &[&str]| sdk.shell(serial, args, Some(&stopped));
    shell(&["am", "force-stop", app])?;
    let resolved = shell(&[
        "cmd",
        "package",
        "resolve-activity",
        "--brief",
        "-a",
        "android.intent.action.MAIN",
        "-c",
        "android.intent.category.LAUNCHER",
        app,
    ])?;
    let component =
        parse::component(&resolved).ok_or_else(|| "The app has no screen to open".to_owned())?;
    let started = shell(&["am", "start", "-n", &format!("'{component}'")])?;
    if started.contains("Error:") {
        return Err(error_summary(&started));
    }
    let asked = Instant::now();
    while !stopped() && asked.elapsed() < START_TIMEOUT {
        // pidof fails until the process exists.
        if let Ok(found) = shell(&["pidof", "-s", app]) {
            let pid = found.trim();
            if !pid.is_empty() && pid.bytes().all(|b| b.is_ascii_digit()) {
                return Ok(pid.to_owned());
            }
        }
        thread::sleep(START_POLL);
    }
    Err("The app quit as soon as it opened".to_owned())
}

fn run_app(session: &Session, request: &RunRequest, emit: &dyn Fn(RunEvent)) -> Result<(), String> {
    let RunRequest {
        project,
        device,
        is_virtual,
        target,
    } = request;
    let sdk = Sdk::find()?;
    let phase = |phase| emit(RunEvent::Phase { phase });
    let note = |text: &str| {
        emit(RunEvent::Output {
            text: format!("\n{text}\n"),
        })
    };
    let stopped = || session.stopped();
    phase(RunPhase::Building);
    let serial = if *is_virtual {
        emulator_serial(&sdk, device, session, &note)?
    } else {
        device.clone()
    };
    let variant = match target {
        Some(variant) => variant.clone(),
        None => variants(&sdk, project, Some(&stopped))?.swap_remove(0),
    };
    let module = parse::module_path(&project.path, &project.project)?;
    let task = format!("{module}:{}", parse::install_task(&variant));
    note(&format!("Building variant {variant}"));
    let mut build = gradle(&sdk, &project.path, &[&task, "--console=plain"])?;
    // Installs on the chosen device only.
    build.env("ANDROID_SERIAL", &serial);
    if !streamed(session, build, Some(BUILD), || true, emit)? {
        return Ok(());
    }

    phase(RunPhase::Launching);
    note("Launching");
    let outputs = Path::new(&project.project).join("build/outputs/apk");
    let app = app_id(&outputs, &variant, 3)
        .ok_or_else(|| "Could not read the id of the built app".to_owned())?;
    let pid = launch(&sdk, &serial, &app, session)?;
    let mut follow = Command::new("/bin/sh");
    follow
        .args(["-c", FOLLOW, "follow"])
        .arg(sdk.adb_path())
        .args([&serial, &pid]);
    phase(RunPhase::Running);
    let started = Instant::now();
    if streamed(session, follow, None, || false, emit)? {
        let crash = || {
            let pid = format!("--pid={pid}");
            sdk.adb(&["-s", &serial, "logcat", "-d", "-b", "crash", &pid], None)
                .is_ok_and(|log| log.contains("FATAL"))
        };
        if started.elapsed() < LAUNCH_FAILURE && crash() {
            return Err("The app crashed on launch".to_owned());
        }
        note("The app exited");
    } else {
        let _ = sdk.shell(&serial, &["am", "force-stop", &app], None);
    }
    Ok(())
}
