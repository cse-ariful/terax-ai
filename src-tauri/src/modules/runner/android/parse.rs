use std::path::Path;

use serde_json::Value;

use super::super::RunDevice;

#[derive(Debug, PartialEq)]
pub struct Connected {
    pub serial: String,
    /// `device` when usable.
    pub state: String,
    pub model: Option<String>,
}

impl Connected {
    pub fn is_emulator(&self) -> bool {
        self.serial.starts_with("emulator-")
    }
}

/// `adb devices -l`.
pub fn connected(listing: &str) -> Vec<Connected> {
    listing
        .lines()
        .filter_map(|line| {
            let mut words = line.split_whitespace();
            let (serial, state) = (words.next()?, words.next()?);
            if !matches!(state, "device" | "unauthorized" | "offline") {
                return None;
            }
            Some(Connected {
                serial: serial.to_owned(),
                state: state.to_owned(),
                model: words
                    .find_map(|word| word.strip_prefix("model:"))
                    .map(str::to_owned),
            })
        })
        .collect()
}

/// `emulator -list-avds`, which may print log lines among the names.
pub fn avds(listing: &str) -> Vec<String> {
    listing
        .lines()
        .map(str::trim)
        .filter(|line| {
            !line.is_empty()
                && !line.starts_with('-')
                && line
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
        })
        .map(str::to_owned)
        .collect()
}

/// Physical devices, then emulators, which are known by name since their
/// serial changes. `running` pairs a serial with the emulator's name.
pub fn devices(
    connected: &[Connected],
    avds: &[String],
    running: &[(String, String)],
) -> Vec<RunDevice> {
    let label = |name: &str| name.replace('_', " ");
    let physical = connected
        .iter()
        .filter(|device| !device.is_emulator())
        .map(|device| RunDevice {
            id: device.serial.clone(),
            name: label(device.model.as_deref().unwrap_or(&device.serial)),
            group: "Devices".to_owned(),
            is_virtual: false,
            booted: false,
            disabled_reason: match device.state.as_str() {
                "unauthorized" => Some("Allow USB debugging on the device".to_owned()),
                "offline" => Some("Offline".to_owned()),
                _ => None,
            },
            platform: None,
        });
    let emulators = avds.iter().map(|avd| RunDevice {
        id: avd.clone(),
        name: label(avd),
        group: "Emulators".to_owned(),
        is_virtual: true,
        booted: running.iter().any(|(_, name)| name == avd),
        disabled_reason: None,
        platform: None,
    });
    // Started by another tool: reachable by serial only.
    let unnamed = connected
        .iter()
        .filter(|device| {
            device.is_emulator()
                && device.state == "device"
                && !running
                    .iter()
                    .any(|(serial, name)| serial == &device.serial && avds.contains(name))
        })
        .map(|device| RunDevice {
            id: device.serial.clone(),
            name: device.serial.clone(),
            group: "Emulators".to_owned(),
            is_virtual: false,
            booted: true,
            disabled_reason: None,
            platform: None,
        });
    physical.chain(emulators).chain(unnamed).collect()
}

/// The Gradle path of the module in `dir`, empty for the root itself.
pub fn module_path(root: &str, dir: &str) -> Result<String, String> {
    let relative = Path::new(dir)
        .strip_prefix(root)
        .map_err(|_| format!("the module is outside the project: {dir}"))?;
    Ok(relative
        .iter()
        .map(|part| format!(":{}", part.to_string_lossy()))
        .collect())
}

pub fn install_task(variant: &str) -> String {
    let mut chars = variant.chars();
    let first = chars.next().map(|c| c.to_ascii_uppercase());
    format!(
        "install{}{}",
        first.into_iter().collect::<String>(),
        chars.as_str()
    )
}

/// From install task names: the variants that can be installed, `debug` first.
pub fn variants(tasks: &str) -> Vec<String> {
    let mut found: Vec<String> = tasks
        .lines()
        .filter_map(|line| {
            let name = line.split(" - ").next()?.trim();
            let variant = name.strip_prefix("install")?;
            let mut chars = variant.chars();
            let first = chars.next()?;
            let is_test = variant.ends_with("AndroidTest") || variant.ends_with("UnitTest");
            if !first.is_ascii_uppercase()
                || is_test
                || !variant
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '_')
            {
                return None;
            }
            Some(format!("{}{}", first.to_ascii_lowercase(), chars.as_str()))
        })
        .collect();
    found.sort_by_key(|variant| match variant.as_str() {
        "debug" => 0,
        name if name.ends_with("Debug") => 1,
        _ => 2,
    });
    found
}

/// From `output-metadata.json`. Screened, because it reaches the device shell.
pub fn app_id(metadata: &[u8], variant: &str) -> Option<String> {
    let root: Value = serde_json::from_slice(metadata).ok()?;
    if root["variantName"] != variant {
        return None;
    }
    let id = root["applicationId"].as_str()?;
    id.bytes()
        .all(|b| b.is_ascii_alphanumeric() || b"._".contains(&b))
        .then(|| id.to_owned())
}

/// The `package/Activity` line of `cmd package resolve-activity --brief`.
pub fn component(resolved: &str) -> Option<String> {
    resolved
        .lines()
        .rev()
        .map(str::trim)
        .find(|line| {
            line.contains('/')
                && line
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"._$/".contains(&b))
        })
        .map(str::to_owned)
}

#[cfg(test)]
#[path = "tests/parse.rs"]
mod tests;
