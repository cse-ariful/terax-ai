//! Builds and runs apps. Each kind of project implements `Runner`.

mod android;
pub mod command;
mod exec;
mod flutter;
mod ios;
mod stream;

use serde::{Deserialize, Serialize};
use tauri::ipc::Channel;
use tauri::Manager;

use crate::modules::workspace::{authorize_spawn_cwd, WorkspaceEnv, WorkspaceRegistry};

#[derive(Clone, Copy, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub enum RunKind {
    Ios,
    Android,
    Flutter,
}

#[derive(Deserialize, specta::Type)]
pub struct RunProject {
    /// What gets built.
    pub path: String,
    /// The app's own project inside it, which may be the same as `path`.
    pub project: String,
}

/// Where a project that targets several platforms can run.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub enum RunPlatform {
    Ios,
    Android,
    Macos,
    Web,
}

#[derive(Debug, PartialEq, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct RunDevice {
    pub id: String,
    pub name: String,
    /// The heading it is listed under; physical devices use "Devices".
    pub group: String,
    /// A simulator or an emulator.
    pub is_virtual: bool,
    pub booted: bool,
    pub disabled_reason: Option<String>,
    /// Set only by runners that list more than one platform.
    pub platform: Option<RunPlatform>,
}

#[derive(Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct RunRequest {
    pub project: RunProject,
    pub device: String,
    pub is_virtual: bool,
    /// The scheme or build variant, or none for the default.
    pub target: Option<String>,
}

#[derive(Clone, Copy, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub enum RunPhase {
    Building,
    Launching,
    Running,
}

#[derive(Clone, Serialize, specta::Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RunEvent {
    Phase { phase: RunPhase },
    Output { text: String },
}

trait Runner: Sync {
    /// Whether this computer can run this kind of project, else why not.
    fn supported(&self) -> Result<(), &'static str>;
    /// Building runs the project's scripts, so only these paths are built.
    fn check_path(&self, path: &str) -> Result<(), String>;
    fn devices(&self) -> Result<Vec<RunDevice>, String>;
    /// Schemes or build variants, the default first.
    fn targets(&self, project: &RunProject) -> Result<Vec<String>, String>;
    /// Builds, launches and follows the app until it ends or is stopped.
    fn run(
        &self,
        session: &stream::Session,
        request: &RunRequest,
        emit: &dyn Fn(RunEvent),
    ) -> Result<(), String>;
}

fn runner(kind: RunKind) -> &'static dyn Runner {
    match kind {
        RunKind::Ios => &ios::Ios,
        RunKind::Android => &android::Android,
        RunKind::Flutter => &flutter::Flutter,
    }
}

fn authorize(
    runner: &dyn Runner,
    registry: &WorkspaceRegistry,
    project: &RunProject,
) -> Result<(), String> {
    for path in [&project.path, &project.project] {
        runner.check_path(path)?;
        authorize_spawn_cwd(registry, Some(path), &WorkspaceEnv::Local)?;
    }
    Ok(())
}

/// One run per app in each window, so several apps can run side by side.
fn owner(window: &str, id: &str) -> String {
    // The prefix keeps it apart from commands, which end with their window.
    format!("run\n{window}\n{id}")
}

/// Ends every build and console still attached, when the app quits.
pub fn stop_all() {
    stream::kill_all();
}

#[tauri::command]
#[specta::specta]
pub async fn runner_devices(kind: RunKind) -> Result<Vec<RunDevice>, String> {
    let runner = runner(kind);
    if runner.supported().is_err() {
        return Ok(Vec::new());
    }
    tauri::async_runtime::spawn_blocking(move || runner.devices())
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
#[specta::specta]
pub async fn runner_targets(
    app: tauri::AppHandle,
    kind: RunKind,
    project: RunProject,
) -> Result<Vec<String>, String> {
    let runner = runner(kind);
    if runner.supported().is_err() {
        return Ok(Vec::new());
    }
    tauri::async_runtime::spawn_blocking(move || {
        authorize(runner, &app.state::<WorkspaceRegistry>(), &project)?;
        runner.targets(&project)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
#[specta::specta]
pub async fn runner_run(
    app: tauri::AppHandle,
    window: tauri::Window,
    kind: RunKind,
    id: String,
    request: RunRequest,
    on_event: Channel<RunEvent>,
) -> Result<(), String> {
    let runner = runner(kind);
    runner.supported()?;
    let session = stream::begin(&owner(window.label(), &id));
    tauri::async_runtime::spawn_blocking(move || {
        authorize(runner, &app.state::<WorkspaceRegistry>(), &request.project)?;
        let result = runner.run(&session, &request, &|event| {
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
pub fn runner_stop(window: tauri::Window, id: String) {
    stream::stop(&owner(window.label(), &id));
}

/// Hot reloads the running app, or restarts it with `restart`.
#[tauri::command]
#[specta::specta]
pub fn runner_reload(window: tauri::Window, id: String, restart: bool) -> Result<(), String> {
    stream::reload(&owner(window.label(), &id), restart)
}
