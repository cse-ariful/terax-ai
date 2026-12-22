use super::*;

#[test]
fn summarizes_errors_before_the_tail() {
    assert_eq!(error_summary("note\na: error: no\nlast"), "a: error: no");
    assert_eq!(error_summary("1\n2\n3\n4\n5\n\n6\n"), "2\n3\n4\n5\n6");
}

#[test]
fn reads_kotlin_errors_and_gradle_explanations() {
    assert_eq!(error_summary("x\ne: a.kt: no\ny"), "e: a.kt: no");
    let gradle = "FAILURE: Build failed\n\n* What went wrong:\nSDK is missing\n\n* Try:\nrerun";
    assert_eq!(error_summary(gradle), "SDK is missing");
}
