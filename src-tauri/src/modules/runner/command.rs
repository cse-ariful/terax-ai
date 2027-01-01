//! Commands saved on a project, such as servers and code generators.

use std::path::Path;

use tauri::ipc::Channel;
use tauri::Manager;

use super::stream;
use crate::modules::lsp::env::server_env_overlay;
use crate::modules::shell::build_oneshot_command;
use crate::modules::workspace::{
    authorize_user_spawn_cwd, resolve_path, WorkspaceEnv, WorkspaceRegistry,
};

/// A window label cannot hold a newline, so a command belongs to one window.
fn owner(window: &str, id: &str) -> String {
    format!("{window}\n{id}")
}

/// Runs until the command ends. `Ok(None)` means it was stopped.
fn run(
    session: &stream::Session,
    command: &str,
    cwd: &Path,
    output: impl FnMut(String),
) -> Result<Option<i32>, String> {
    let command = command.trim();
    if command.is_empty() {
        return Err("The command is empty".to_owned());
    }
    let mut cmd = build_oneshot_command(command, &WorkspaceEnv::Local, None)?;
    cmd.current_dir(cwd)
        // An app opened from the Finder lacks the shell's PATH.
        .envs(server_env_overlay())
        // A dev build inherits these from cargo, and xcodebuild reads them.
        .env_remove("SDKROOT")
        .env_remove("MACOSX_DEPLOYMENT_TARGET");
    crate::modules::proc::hide_console(&mut cmd);
    match stream::run(session, &mut cmd, None, output).map_err(|e| e.to_string())? {
        None => Ok(None),
        Some(status) => status
            .code()
            .map(Some)
            .ok_or_else(|| "Ended by a signal".to_owned()),
    }
}

/// Starts a command, stopping an earlier run of it. Resolves with its exit code.
#[tauri::command]
#[specta::specta]
pub async fn runner_command_run(
    app: tauri::AppHandle,
    window: tauri::Window,
    id: String,
    command: String,
    cwd: String,
    on_output: Channel<String>,
) -> Result<Option<i32>, String> {
    let session = stream::begin(&owner(window.label(), &id));
    tauri::async_runtime::spawn_blocking(move || {
        // The user started it, as they would by opening a terminal there.
        authorize_user_spawn_cwd(
            &app.state::<WorkspaceRegistry>(),
            Some(&cwd),
            &WorkspaceEnv::Local,
        )?;
        let cwd = resolve_path(cwd.trim(), &WorkspaceEnv::Local);
        run(&session, &command, &cwd, |text| {
            // A closed window only loses the log; the command is ended separately.
            let _ = on_output.send(text);
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
#[specta::specta]
pub fn runner_command_stop(window: tauri::Window, id: String) {
    stream::stop(&owner(window.label(), &id));
}

/// Ends the commands of a window that is gone, as nothing else can stop them.
pub fn window_closed(window: &str) {
    stream::stop_prefixed(&owner(window, ""));
}

#[cfg(all(test, unix))]
#[path = "tests/command.rs"]
mod tests;
