use super::*;

#[test]
fn puts_the_scheme_named_like_the_project_first() {
    let listing = br#"{"project":{"schemes":["Admin","Kit","shop"]}}"#;
    assert_eq!(schemes(listing, "Shop").unwrap(), ["shop", "Admin", "Kit"]);
    assert_eq!(schemes(listing, "Other").unwrap(), ["Admin", "Kit", "shop"]);
    assert!(schemes(br#"{"project":{"schemes":[]}}"#, "Shop").is_err());
    let noisy = b"Resolved source packages:\n  Kit: {local}\n{\"project\":{\"schemes\":[\"A\"]}}";
    assert_eq!(schemes(noisy, "A").unwrap(), ["A"]);
}

#[test]
fn builds_the_chosen_scheme_while_it_exists() {
    let listing = br#"{"project":{"schemes":["Admin","Shop"]}}"#;
    assert_eq!(
        pick_scheme(listing, "Shop", Some("Admin")).unwrap(),
        "Admin"
    );
    assert_eq!(pick_scheme(listing, "Shop", Some("Gone")).unwrap(), "Shop");
    assert_eq!(pick_scheme(listing, "Shop", None).unwrap(), "Shop");
}

#[test]
fn finds_the_ios_app_among_the_targets() {
    let settings = br#"[
        {"buildSettings":{"WRAPPER_EXTENSION":"app","PLATFORM_NAME":"watchos"}},
        {"buildSettings":{"WRAPPER_EXTENSION":"app","PLATFORM_NAME":"iphonesimulator",
            "TARGET_BUILD_DIR":"/d","WRAPPER_NAME":"My App.app",
            "PRODUCT_BUNDLE_IDENTIFIER":"com.example.app"}}
    ]"#;
    assert_eq!(
        built_app(settings).unwrap(),
        BuiltApp {
            path: "/d/My App.app".to_owned(),
            bundle_id: "com.example.app".to_owned(),
        }
    );
}

#[test]
fn summarizes_errors_before_the_tail() {
    assert_eq!(error_summary("note\na: error: no\nlast"), "a: error: no");
    assert_eq!(error_summary("1\n2\n3\n4\n5\n\n6\n"), "2\n3\n4\n5\n6");
}
