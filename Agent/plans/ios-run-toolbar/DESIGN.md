# Design: iOS run controls in the toolbar

## Components

### Frontend (`web/src`)
- `features/toolbar/`: new. `registry.ts` (list of built-in extensions: `id`, `available()`, lazy component), `ToolbarSlot.tsx`.
- `features/toolbar/ios/`: new. `IosRunControls.tsx` (thin), `model.ts` (pure: default selection, labels, visibility), `selection.ts` (localStorage).
- `features/header/Header.tsx`: new `extensions?: Element` prop rendered before `SearchInline`.
- `app/App.tsx`: passes `root()`, `environment()` and the log tab opener; registers the `run-log` pane.
- `features/run-log/RunLogPane.tsx`: new, read-only CodeMirror, loaded on first use, reuses the editor search target.
- `features/panes/PaneContent.tsx`, `features/tabs/tabPresentation.tsx`: label and icon for `run-log`.
- `features/palette/actions.ts`: the two actions.

### Rust (`src-tauri`)
- `src/modules/ios/`: new.
  - Pure, compiled on every OS so CI can test it: `detect.rs` (iOS markers in `project.pbxproj`, workspace references, candidate choice), `schemes.rs` (`.xcscheme` and `xcodebuild -list -json`), `devices.rs` (`simctl` and `devicectl` JSON), `commands_line.rs` (argument lists), `run.rs` (state machine).
  - Shell: `mod.rs` (Tauri commands, processes; macOS only behaviour, "unsupported" elsewhere).
- `crates/terax-state/src/workspace/`: `TabKind::RunLog` / `OpenTab::RunLog`, never persisted, one per space.
- `src/lib.rs`: register commands; regenerate bindings with `TERAX_UPDATE_BINDINGS=1 cargo test --locked typescript_bindings_match`.

## Contracts (Tauri commands)
| Command | Returns |
|---|---|
| `ios_detect(dir)` | `Option<IosProject { dir, path, kind, name }>` |
| `ios_schemes(project)` | `Vec<String>` |
| `ios_devices()` | `Vec<IosDevice { udid, name, kind, os, booted, disabledReason? }>` or `xcodeMissing` error |
| `ios_run(project, scheme, udid)` | run id |
| `ios_stop()` | none |
| `ios_run_snapshot()` | `{ runId, phase, projectName, scheme, device }` |
| `ios_run_logs(since)` | `{ bytes, nextOffset, dropped }` |

Event `terax:ios-run` (to the owning window only): the snapshot, on every phase change. Every command that takes a directory checks it against `WorkspaceRegistry`.

## Run pipeline
1. `xcodebuild -workspace|-project P -scheme S -configuration Debug -destination id=U build`
2. `xcodebuild ... -showBuildSettings -json` gives `TARGET_BUILD_DIR`, `WRAPPER_NAME`, `PRODUCT_BUNDLE_IDENTIFIER`.
3. Simulator: `simctl boot` (already booted is fine), `open -a Simulator`, `simctl bootstatus`, `simctl install`, `simctl launch --console-pty --terminate-running-process`.
4. Device: `devicectl device install app`, `devicectl device process launch --console --terminate-existing`.
5. Stop: simulator uses `simctl terminate` then kills the process group. Device sends SIGTERM to `devicectl` (it forwards signals to the app), waits up to 3 s, then kills the group. `ProcessGroup` only sends SIGKILL today, so it gains a graceful terminate. **To verify on hardware (P2.T1).**

States: `idle -> building -> launching -> running -> idle`, with `failed` from `building` or `launching`. Each run has an id; events from an older id are dropped.

Output goes into the existing `BoundedRingBuffer` (4 MiB), ANSI sequences stripped. No shell is involved; `/usr/bin/xcrun` is called by absolute path and children inherit the app environment, like builds started from Xcode.

## Decisions
- DEC-1 Built-in extension registry in the frontend, one slot (user, Q-4).
- DEC-2 A dedicated Rust `ios` module reusing `ProcessGroup` and `BoundedRingBuffer`, not `shell_bg_spawn`, which needs a shell command string (convention: Rust owns processes).
- DEC-3 iOS is decided by `SDKROOT = iphoneos`, `IPHONEOS_DEPLOYMENT_TARGET` or `SUPPORTED_PLATFORMS` containing `iphoneos` in `project.pbxproj`. For a workspace, its referenced projects except `Pods` are read (convention: cheap, no process).
- DEC-4 App schemes come from `.xcscheme` files whose launch target ends in `.app`; only when there are no scheme files, fall back to `xcodebuild -list -json` (faster, avoids package resolution and Pods noise).
- DEC-5 Scheme and device are remembered in `localStorage` per project path (view state only).
- DEC-6 Default DerivedData, so builds share Xcode's incremental cache.

## Risks
- `devicectl` JSON is in transition (Xcode 27 marks old keys deprecated). The parser reads `properties.*` and falls back to `connectionProperties`, `deviceProperties`, `hardwareProperties`.
- Xcode 27 also lists simulators in `devicectl`; physical means `hardware.fidelity == "physical"`.
- A long first build shows only the phase, no percentage, in v1.
