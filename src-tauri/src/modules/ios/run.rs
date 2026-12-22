use serde::Serialize;
use serde_json::Value;

const ERROR_LINES: usize = 5;

#[derive(Clone, Copy, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub enum IosRunPhase {
    Building,
    Launching,
    Running,
}

#[derive(Clone, Serialize, specta::Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum IosRunEvent {
    Phase { phase: IosRunPhase },
    Output { text: String },
}

#[derive(Debug, PartialEq)]
pub struct BuiltApp {
    pub path: String,
    pub bundle_id: String,
}

// xcodebuild can print package resolution notes ahead of the JSON.
fn json_body(output: &[u8], open: u8) -> &[u8] {
    let start = (0..output.len())
        .find(|&i| output[i] == open && (i == 0 || output[i - 1] == b'\n'))
        .unwrap_or(0);
    &output[start..]
}

/// From `xcodebuild -list -json`: the scheme named like the project, else the first.
pub fn pick_scheme(listing: &[u8], name: &str) -> Result<String, String> {
    let root: Value =
        serde_json::from_slice(json_body(listing, b'{')).map_err(|e| e.to_string())?;
    let schemes: Vec<&str> = root["project"]["schemes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    schemes
        .iter()
        .find(|scheme| scheme.eq_ignore_ascii_case(name))
        .or_else(|| schemes.first())
        .map(|scheme| (*scheme).to_owned())
        .ok_or_else(|| "The project has no scheme to run".to_owned())
}

/// From `xcodebuild -showBuildSettings -json`: the iOS app, not a watch app.
pub fn built_app(settings: &[u8]) -> Result<BuiltApp, String> {
    let targets: Vec<Value> =
        serde_json::from_slice(json_body(settings, b'[')).map_err(|e| e.to_string())?;
    targets
        .iter()
        .map(|target| &target["buildSettings"])
        .find(|s| {
            s["WRAPPER_EXTENSION"] == "app"
                && s["PLATFORM_NAME"]
                    .as_str()
                    .is_some_and(|platform| platform.starts_with("iphone"))
        })
        .and_then(|s| {
            Some(BuiltApp {
                path: format!(
                    "{}/{}",
                    s["TARGET_BUILD_DIR"].as_str()?,
                    s["WRAPPER_NAME"].as_str()?
                ),
                bundle_id: s["PRODUCT_BUNDLE_IDENTIFIER"].as_str()?.to_owned(),
            })
        })
        .ok_or_else(|| "The scheme does not build an iOS app".to_owned())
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
        .filter(|line| line.contains("error:"))
        .collect();
    chosen.dedup();
    if chosen.is_empty() {
        chosen = lines[lines.len().saturating_sub(ERROR_LINES)..].to_vec();
    }
    chosen.truncate(ERROR_LINES);
    chosen.join("\n")
}

#[cfg(test)]
#[path = "tests/run.rs"]
mod tests;
