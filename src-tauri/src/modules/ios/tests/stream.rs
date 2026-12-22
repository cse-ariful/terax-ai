use super::*;

fn sh(script: &str) -> Command {
    let mut cmd = Command::new("/bin/sh");
    cmd.arg("-c").arg(script);
    cmd
}

#[test]
fn forwards_both_streams_and_the_exit_code() {
    let mut seen = String::new();
    let status = run(
        &begin("output"),
        &mut sh("printf 'one\\r\\ntail'; printf 'two\\n' >&2; exit 3"),
        Some(Duration::from_secs(10)),
        |text| seen.push_str(&text),
    )
    .unwrap();
    assert_eq!(status.and_then(|status| status.code()), Some(3));
    for part in ["one\n", "tail", "two\n"] {
        assert!(seen.contains(part), "{seen:?}");
    }
}

#[test]
fn stopping_lets_the_child_clean_up() {
    let mut seen = String::new();
    let status = run(
        &begin("graceful"),
        &mut sh("trap 'echo bye; exit 0' TERM; echo ready; sleep 30 & wait"),
        None,
        |text| {
            seen.push_str(&text);
            stop("graceful");
        },
    )
    .unwrap();
    assert!(status.is_none());
    assert!(seen.contains("bye"), "{seen:?}");
}

#[test]
fn a_child_that_ignores_stop_is_killed_with_its_descendants() {
    let started = Instant::now();
    let status = run(
        &begin("stubborn"),
        &mut sh("trap '' TERM; echo ready; sleep 30 & wait"),
        None,
        |_| stop("stubborn"),
    )
    .unwrap();
    assert!(status.is_none());
    assert!(started.elapsed() < Duration::from_secs(10));
}

#[test]
fn a_new_run_stops_the_previous_one_and_nothing_else_starts_in_it() {
    let first = begin("replaced");
    let other = begin("bystander");
    let second = begin("replaced");
    assert!(first.stopped() && !second.stopped() && !other.stopped());
    let status = run(&first, &mut sh("echo no"), None, |_| panic!("it ran")).unwrap();
    assert!(status.is_none());
}

#[test]
fn keeps_an_unfinished_line_for_the_next_batch() {
    let mut pending = b"done\nhalf".to_vec();
    assert_eq!(take_text(&mut pending, false).unwrap(), "done\n");
    assert_eq!(take_text(&mut pending, false), None);
    assert_eq!(take_text(&mut pending, true).unwrap(), "half");
}
