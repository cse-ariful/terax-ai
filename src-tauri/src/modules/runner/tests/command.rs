use std::time::Duration;

use super::*;

#[test]
fn runs_in_its_folder_and_reports_the_exit_code() {
    let folder = tempfile::tempdir().unwrap();
    std::fs::write(folder.path().join("marker"), "").unwrap();
    let mut seen = String::new();
    let session = stream::begin(&owner("cwd", "a"));
    let code = run(&session, "ls; exit 3", folder.path(), |text| {
        seen.push_str(&text)
    });
    assert_eq!(code, Ok(Some(3)));
    assert!(seen.contains("marker"), "{seen:?}");
}

#[test]
fn an_empty_command_does_not_start() {
    let session = stream::begin(&owner("empty", "a"));
    assert!(run(&session, "  ", Path::new("/"), |_| {}).is_err());
}

#[test]
fn closing_a_window_stops_only_its_commands() {
    let mine = stream::begin(&owner("closing", "a"));
    let other = stream::begin(&owner("closing-2", "a"));
    window_closed("closing");
    assert!(mine.stopped());
    assert!(!other.stopped());
    let started = std::time::Instant::now();
    assert_eq!(run(&mine, "sleep 30", Path::new("/"), |_| {}), Ok(None));
    assert!(started.elapsed() < Duration::from_secs(5));
}
