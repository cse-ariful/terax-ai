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

/// From `xcodebuild -list -json`, with the scheme named like the project first.
pub fn schemes(listing: &[u8], name: &str) -> Result<Vec<String>, String> {
    let root: Value =
        serde_json::from_slice(json_body(listing, b'{')).map_err(|e| e.to_string())?;
    let mut schemes: Vec<String> = root["project"]["schemes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(str::to_owned)
        .collect();
    if schemes.is_empty() {
        return Err("The project has no scheme to run".to_owned());
    }
    if let Some(at) = schemes.iter().position(|s| s.eq_ignore_ascii_case(name)) {
        schemes[..=at].rotate_right(1);
    }
    Ok(schemes)
}

/// The chosen scheme while the project still has it, else the default.
pub fn pick_scheme(listing: &[u8], name: &str, chosen: Option<&str>) -> Result<String, String> {
    let mut all = schemes(listing, name)?;
    let at = chosen.and_then(|chosen| all.iter().position(|s| s == chosen));
    Ok(all.swap_remove(at.unwrap_or(0)))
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
