use serde::Serialize;
use serde_json::Value;

const MIN_PHYSICAL_MAJOR: u32 = 17;

#[derive(Debug, PartialEq, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub enum IosDeviceKind {
    Simulator,
    Physical,
}

#[derive(Debug, PartialEq, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct IosDevice {
    pub udid: String,
    pub name: String,
    pub kind: IosDeviceKind,
    pub os: String,
    pub booted: bool,
    pub disabled_reason: Option<String>,
}

fn version_key(os: &str) -> Vec<u32> {
    os.split('.')
        .map(|part| part.parse().unwrap_or(0))
        .collect()
}

/// `simctl list devices available --json`, newest iOS first.
pub fn simulators(json: &[u8]) -> Result<Vec<IosDevice>, String> {
    let root: Value = serde_json::from_slice(json).map_err(|e| e.to_string())?;
    let runtimes = root["devices"]
        .as_object()
        .ok_or("unexpected simctl output")?;
    let mut found = Vec::new();
    for (runtime, list) in runtimes {
        let Some((_, version)) = runtime.split_once(".SimRuntime.iOS-") else {
            continue;
        };
        let os = version.replace('-', ".");
        for device in list.as_array().into_iter().flatten() {
            let (Some(udid), Some(name)) = (device["udid"].as_str(), device["name"].as_str())
            else {
                continue;
            };
            if device["isAvailable"].as_bool() == Some(false) {
                continue;
            }
            found.push(IosDevice {
                udid: udid.to_owned(),
                name: name.to_owned(),
                kind: IosDeviceKind::Simulator,
                os: os.clone(),
                booted: device["state"] == "Booted",
                disabled_reason: None,
            });
        }
    }
    found.sort_by(|a, b| {
        version_key(&b.os)
            .cmp(&version_key(&a.os))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(found)
}

// Xcode 27 moved these under `properties` and deprecated the old keys.
fn section<'a>(device: &'a Value, current: &str, legacy: &str) -> &'a Value {
    let value = &device["properties"][current];
    if value.is_object() {
        value
    } else {
        &device[legacy]
    }
}

/// `devicectl list devices --json-output -`: paired physical iPhones and iPads.
pub fn physical(json: &[u8]) -> Result<Vec<IosDevice>, String> {
    let root: Value = serde_json::from_slice(json).map_err(|e| e.to_string())?;
    let devices = root["result"]["devices"]
        .as_array()
        .ok_or("unexpected devicectl output")?;
    let mut found: Vec<IosDevice> = devices.iter().filter_map(physical_device).collect();
    found.sort_by_key(|device| device.name.to_lowercase());
    Ok(found)
}

fn physical_device(device: &Value) -> Option<IosDevice> {
    let hardware = section(device, "hardware", "hardwareProperties");
    let connection = section(device, "connection", "connectionProperties");
    let state = section(device, "state", "deviceProperties");

    let transport = connection["transportType"].as_str();
    let is_physical = match hardware["fidelity"]
        .as_str()
        .or_else(|| hardware["reality"].as_str())
    {
        Some(reality) => reality == "physical",
        None => transport != Some("sameMachine"),
    };
    let platform = hardware["osPlatform"]
        .as_str()
        .or_else(|| hardware["platform"].as_str());
    if !is_physical || platform != Some("iOS") || connection["pairingState"] != "paired" {
        return None;
    }

    let os = device["properties"]["software"]["osVersionNumber"]["stringValue"]
        .as_str()
        .or_else(|| device["deviceProperties"]["osVersionNumber"].as_str())
        .unwrap_or_default();
    let developer_mode = &state["developerModeStatus"];
    let disabled_reason = if version_key(os)
        .first()
        .is_some_and(|major| (1..MIN_PHYSICAL_MAJOR).contains(major))
    {
        Some("Needs iOS 17 or later")
    } else if transport.is_none() {
        Some("Not connected")
    } else if developer_mode == "disabled" || developer_mode.get("disabled").is_some() {
        Some("Developer Mode is off")
    } else {
        None
    };

    Some(IosDevice {
        udid: hardware["udid"].as_str()?.to_owned(),
        name: state["name"]
            .as_str()
            .or_else(|| hardware["marketingName"].as_str())?
            .to_owned(),
        kind: IosDeviceKind::Physical,
        os: os.to_owned(),
        booted: false,
        disabled_reason: disabled_reason.map(str::to_owned),
    })
}

#[cfg(test)]
#[path = "tests/devices.rs"]
mod tests;
