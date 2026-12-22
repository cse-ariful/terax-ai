use std::sync::OnceLock;

use regex::Regex;

use super::super::{RunDevice, RunPlatform};

#[derive(Debug, PartialEq)]
pub struct Target {
    pub label: String,
    /// A file name in `lib/`.
    pub entry: String,
    pub flavor: Option<String>,
}

pub fn is_entry(name: &str) -> bool {
    name == "main.dart" || (name.starts_with("main_") && name.ends_with(".dart"))
}

/// `dev` also belongs to `main_development.dart`, when nothing matches exactly.
fn entry_for<'a>(flavor: &str, entries: &'a [String]) -> Option<&'a String> {
    let flavor = flavor.to_lowercase();
    let suffix = |entry: &str| {
        entry
            .strip_prefix("main_")
            .and_then(|rest| rest.strip_suffix(".dart"))
            .map(str::to_lowercase)
    };
    entries
        .iter()
        .find(|entry| suffix(entry).is_some_and(|s| s == flavor))
        .or_else(|| {
            entries.iter().find(|entry| {
                suffix(entry)
                    .is_some_and(|s| s.starts_with(&flavor) || flavor.starts_with(s.as_str()))
            })
        })
        .or_else(|| entries.iter().find(|entry| *entry == "main.dart"))
}

/// What can be run: each flavor with its entry point, or else each entry point.
pub fn targets(mut entries: Vec<String>, flavors: &[String]) -> Vec<Target> {
    entries.sort_by_key(|entry| (entry != "main.dart", entry.to_lowercase()));
    if flavors.is_empty() {
        return entries
            .into_iter()
            .map(|entry| Target {
                label: entry.clone(),
                entry,
                flavor: None,
            })
            .collect();
    }
    flavors
        .iter()
        .filter_map(|flavor| {
            let entry = entry_for(flavor, &entries)?.clone();
            Some(Target {
                label: format!("{flavor} · {entry}"),
                entry,
                flavor: Some(flavor.clone()),
            })
        })
        .collect()
}

/// The names declared in `productFlavors`, in Groovy or Kotlin build files.
pub fn flavors(build: &str) -> Vec<String> {
    static COMMENTS: OnceLock<Regex> = OnceLock::new();
    static BLOCK: OnceLock<Regex> = OnceLock::new();
    static NAME: OnceLock<Regex> = OnceLock::new();
    let comments = COMMENTS
        .get_or_init(|| Regex::new(r"(?s)/\*.*?\*/|(?m:(^|\s)//[^\n]*)").expect("valid pattern"));
    let block = BLOCK.get_or_init(|| Regex::new(r"\bproductFlavors\s*\{").expect("valid pattern"));
    let name = NAME.get_or_init(|| {
        Regex::new(r#"^(?:(?:create|register|getByName)\s*\(\s*["']([\w-]+)["']\s*\)|(\w+))$"#)
            .expect("valid pattern")
    });

    let build = comments.replace_all(build, "$1");
    let Some(start) = block.find(&build) else {
        return Vec::new();
    };
    let mut found = Vec::new();
    let mut depth = 1;
    let mut head = String::new();
    for ch in build[start.end()..].chars() {
        match ch {
            '{' => {
                if depth == 1 {
                    if let Some(names) = name.captures(head.trim()) {
                        let flavor = names.get(1).or_else(|| names.get(2));
                        found.extend(flavor.map(|m| m.as_str().to_owned()));
                    }
                }
                depth += 1;
                head.clear();
            }
            '}' => {
                depth -= 1;
                if depth == 0 {
                    break;
                }
                head.clear();
            }
            '\n' | ';' => head.clear(),
            _ => head.push(ch),
        }
    }
    found
}

/// Every platform's devices in one list, their ids marked with the platform.
/// A missing toolchain is explained under its own platform.
pub fn devices(
    ios: Result<Vec<RunDevice>, String>,
    android: Result<Vec<RunDevice>, String>,
    chrome: bool,
) -> Vec<RunDevice> {
    let mut all = Vec::new();
    for (prefix, platform, found) in [
        ("ios", RunPlatform::Ios, ios),
        ("android", RunPlatform::Android, android),
    ] {
        match found {
            Ok(found) => all.extend(found.into_iter().map(|device| RunDevice {
                id: format!("{prefix}:{}", device.id),
                platform: Some(platform),
                ..device
            })),
            Err(error) => all.push(RunDevice {
                disabled_reason: Some(error),
                ..host(&format!("{prefix}:"), "Not available", platform)
            }),
        }
    }
    // Connected hardware first; the sort keeps each platform's own order.
    all.sort_by_key(|device| device.group != "Devices");
    all.push(host("macos:macos", "My Mac", RunPlatform::Macos));
    all.push(RunDevice {
        disabled_reason: (!chrome).then(|| "Google Chrome is not installed".to_owned()),
        ..host("web:chrome", "Chrome", RunPlatform::Web)
    });
    all
}

fn host(id: &str, name: &str, platform: RunPlatform) -> RunDevice {
    RunDevice {
        id: id.to_owned(),
        name: name.to_owned(),
        group: "Devices".to_owned(),
        is_virtual: false,
        booted: false,
        disabled_reason: None,
        platform: Some(platform),
    }
}

#[cfg(test)]
#[path = "tests/parse.rs"]
mod tests;
