use super::*;

const LISTING: &str = "* daemon started successfully\nList of devices attached\nR58M123\tdevice usb:1 model:SM_G991B transport_id:2\nabc unauthorized usb:2\nemulator-5554  device model:sdk_gphone64 transport_id:1\n\n";

#[test]
fn lists_devices_then_emulators_by_name() {
    let connected = connected(LISTING);
    let avds = avds("INFO    | Storing crashdata\nPixel_8\nPixel_3\n");
    let running = [("emulator-5554".to_owned(), "Pixel_8".to_owned())];
    let found = devices(&connected, &avds, &running);
    let summary: Vec<_> = found
        .iter()
        .map(|d| (d.id.as_str(), d.name.as_str(), d.is_virtual, d.booted))
        .collect();
    assert_eq!(
        summary,
        [
            ("R58M123", "SM G991B", false, false),
            ("abc", "abc", false, false),
            ("Pixel_8", "Pixel 8", true, true),
            ("Pixel_3", "Pixel 3", true, false),
        ]
    );
    assert!(found[1].disabled_reason.is_some());
}

#[test]
fn keeps_an_emulator_no_avd_accounts_for() {
    let found = devices(&connected(LISTING), &[], &[]);
    assert_eq!(found.last().map(|d| d.id.as_str()), Some("emulator-5554"));
}

#[test]
fn reads_installable_variants_with_debug_first() {
    let tasks = "Install tasks\n-------------\ninstallBeta - Installs the Beta build.\ninstallFreeDebug - Installs it.\ninstallDebug - Installs it.\ninstallDebugAndroidTest - Tests.\nuninstallAll - Uninstall.\n";
    assert_eq!(variants(tasks), ["debug", "freeDebug", "beta"]);
    assert_eq!(install_task("freeDebug"), "installFreeDebug");
}

#[test]
fn names_modules_as_gradle_does() {
    assert_eq!(module_path("/w/app", "/w/app").unwrap(), "");
    assert_eq!(module_path("/w", "/w/apps/mobile").unwrap(), ":apps:mobile");
    assert!(module_path("/w/a", "/w/b").is_err());
}

#[test]
fn takes_only_safe_ids_and_components() {
    let metadata = br#"{"variantName":"debug","applicationId":"com.example.app"}"#;
    assert_eq!(
        app_id(metadata, "debug").as_deref(),
        Some("com.example.app")
    );
    assert_eq!(app_id(metadata, "release"), None);
    let hostile = br#"{"variantName":"debug","applicationId":"a;reboot"}"#;
    assert_eq!(app_id(hostile, "debug"), None);
    assert_eq!(
        component("priority=0\ncom.example.app/.Main$Alias\n").as_deref(),
        Some("com.example.app/.Main$Alias")
    );
    assert_eq!(component("No activity found\n"), None);
}
