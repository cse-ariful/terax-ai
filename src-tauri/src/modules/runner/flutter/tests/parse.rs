use super::*;

fn owned(names: &[&str]) -> Vec<String> {
    names.iter().map(|name| (*name).to_owned()).collect()
}

#[test]
fn reads_flavors_from_groovy_and_kotlin() {
    let groovy = r#"
        // productFlavors { old {} }
        productFlavors {
            savance {
                dimension = "app"
                resValue "string", "app_name", "Savance"
            }
            visitor { dimension = "app" }
        }
        buildTypes { release {} }
    "#;
    assert_eq!(flavors(groovy), owned(&["savance", "visitor"]));
    let kotlin = r#"productFlavors {
        create("dev") { dimension = "env" }
        register("prod") {}
    }"#;
    assert_eq!(flavors(kotlin), owned(&["dev", "prod"]));
    assert!(flavors("android { buildTypes { release {} } }").is_empty());
}

#[test]
fn pairs_each_flavor_with_its_entry_point() {
    let entries = owned(&["main_visitor.dart", "main.dart", "main_development.dart"]);
    let found = targets(entries, &owned(&["visitor", "dev", "prod"]));
    let pairs: Vec<(&str, &str)> = found
        .iter()
        .map(|t| (t.flavor.as_deref().unwrap_or(""), t.entry.as_str()))
        .collect();
    assert_eq!(
        pairs,
        [
            ("visitor", "main_visitor.dart"),
            ("dev", "main_development.dart"),
            ("prod", "main.dart"),
        ]
    );
}

#[test]
fn lists_entry_points_without_flavors_main_first() {
    let found = targets(owned(&["main_b.dart", "main.dart"]), &[]);
    let labels: Vec<&str> = found.iter().map(|t| t.label.as_str()).collect();
    assert_eq!(labels, ["main.dart", "main_b.dart"]);
}

#[test]
fn lists_every_platform_and_explains_a_missing_one() {
    let all = devices(Err("Xcode is required".to_owned()), Ok(Vec::new()), false);
    let ids: Vec<&str> = all.iter().map(|d| d.id.as_str()).collect();
    assert_eq!(ids, ["ios:", "macos:macos", "web:chrome"]);
    assert_eq!(all[0].disabled_reason.as_deref(), Some("Xcode is required"));
    assert!(all[1].disabled_reason.is_none());
    assert!(all[2].disabled_reason.is_some());
}
