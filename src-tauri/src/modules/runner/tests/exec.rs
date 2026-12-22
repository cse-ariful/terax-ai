use super::*;

#[test]
fn summarizes_errors_before_the_tail() {
    assert_eq!(error_summary("note\na: error: no\nlast"), "a: error: no");
    assert_eq!(error_summary("1\n2\n3\n4\n5\n\n6\n"), "2\n3\n4\n5\n6");
}
