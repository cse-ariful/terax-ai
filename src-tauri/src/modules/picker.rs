//! Native "open" panel behind the new-tab menu.

use rfd::AsyncFileDialog;
use serde::{Deserialize, Serialize};
use tauri::Webview;

#[derive(Clone, Copy, Debug, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub enum PickKind {
    /// A folder. macOS panels also accept a file here; others cannot mix the two.
    Folder,
    File,
}

#[derive(Debug, Serialize, specta::Type)]
pub struct PickedPath {
    pub path: String,
    pub directory: bool,
}

/// `None` when the user cancels.
#[tauri::command]
#[specta::specta]
pub async fn picker_open(
    webview: Webview,
    kind: PickKind,
    start_dir: Option<String>,
) -> Result<Option<PickedPath>, String> {
    if webview.label() != "main" {
        return Err("the file picker belongs to the main window".into());
    }
    let window = webview.window();
    let mut dialog = AsyncFileDialog::new().set_parent(&window);
    if let Some(dir) = start_dir {
        dialog = dialog.set_directory(dir);
    }
    let picked = match kind {
        #[cfg(target_os = "macos")]
        PickKind::Folder => dialog.pick_file_or_folder().await,
        #[cfg(not(target_os = "macos"))]
        PickKind::Folder => dialog.pick_folder().await,
        PickKind::File => dialog.pick_file().await,
    };
    Ok(picked.map(|handle| PickedPath {
        directory: handle.path().is_dir(),
        path: crate::modules::fs::to_canon(handle.path()),
    }))
}
