use super::*;

fn physical_entry(os: &str, transport: Option<&str>, developer_mode: &str) -> Value {
    let mut connection = serde_json::json!({ "pairingState": "paired" });
    if let Some(transport) = transport {
        connection["transportType"] = transport.into();
    }
    let mut mode = serde_json::json!({});
    mode[developer_mode] = serde_json::json!({});
    serde_json::json!({
        "properties": {
            "connection": connection,
            "hardware": { "fidelity": "physical", "osPlatform": "iOS", "udid": "fake-udid" },
            "software": { "osVersionNumber": { "stringValue": os } },
            "state": { "name": "My iPhone", "developerModeStatus": mode }
        }
    })
}

fn parse(devices: Vec<Value>) -> Vec<RunDevice> {
    let json = serde_json::json!({ "result": { "devices": devices } });
    physical(json.to_string().as_bytes()).unwrap()
}

#[test]
fn explains_why_a_physical_device_is_unusable() {
    for (os, transport, mode, reason) in [
        ("27.2", Some("localNetwork"), "enabled", None),
        (
            "16.7",
            Some("wired"),
            "enabled",
            Some("Needs iOS 17 or later"),
        ),
        ("27.2", None, "enabled", Some("Not connected")),
        (
            "27.2",
            Some("wired"),
            "disabled",
            Some("Developer Mode is off"),
        ),
    ] {
        let found = parse(vec![physical_entry(os, transport, mode)]);
        assert_eq!(found[0].disabled_reason.as_deref(), reason, "{os} {mode}");
    }
}

#[test]
fn skips_simulated_entries_and_reads_legacy_keys() {
    let simulated = serde_json::json!({
        "properties": {
            "connection": { "pairingState": "paired", "transportType": "sameMachine" },
            "hardware": { "fidelity": "simulated", "osPlatform": "iOS", "udid": "sim" },
            "state": { "name": "iPhone 17" }
        }
    });
    let legacy = serde_json::json!({
        "connectionProperties": { "pairingState": "paired", "transportType": "wired" },
        "hardwareProperties": { "reality": "physical", "platform": "iOS", "udid": "old" },
        "deviceProperties": { "name": "Old iPhone", "osVersionNumber": "16.7" }
    });
    let found = parse(vec![simulated, legacy]);
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].id, "old");
    assert_eq!(
        found[0].disabled_reason.as_deref(),
        Some("Needs iOS 17 or later")
    );
}

#[test]
fn lists_available_ios_simulators_newest_first() {
    let json = br#"{"devices":{
        "com.apple.CoreSimulator.SimRuntime.iOS-18-6":[
            {"udid":"a","name":"iPhone 16","state":"Booted","isAvailable":true}],
        "com.apple.CoreSimulator.SimRuntime.watchOS-27-0":[
            {"udid":"w","name":"Watch","state":"Shutdown","isAvailable":true}],
        "com.apple.CoreSimulator.SimRuntime.iOS-27-0":[
            {"udid":"b","name":"iPhone 17","state":"Shutdown","isAvailable":true},
            {"udid":"c","name":"Gone","state":"Shutdown","isAvailable":false}]
    }}"#;
    let found = simulators(json).unwrap();
    let summary: Vec<_> = found
        .iter()
        .map(|d| (d.id.as_str(), d.group.as_str(), d.booted))
        .collect();
    assert_eq!(
        summary,
        [
            ("b", "Simulators, iOS 27.0", false),
            ("a", "Simulators, iOS 18.6", true)
        ]
    );
}
