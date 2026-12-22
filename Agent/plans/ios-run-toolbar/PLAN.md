# Plan: iOS run controls in the toolbar

<!-- STATUS:BEGIN -->
**Status**: in-progress
**Current phase**: P1
**Next task**: P1.T1
**Progress**: 0/23 tasks done · 1 in progress · 0 blocked · 0 open questions
**Last updated**: 2026-12-22 12:12
<!-- STATUS:END -->

> This file is the source of truth for progress. To resume, read this file only. Trust `[x]` items. Work one item at a time, in order, and use `scripts/tracker.py` for every change.
> Expected test values come from the confirmed examples in TEST_SPEC.md and fixtures/, never from the implementation.
>
> Markers: `[ ]` todo, `[~]` in progress, `[x]` done, `[!]` blocked, `[-]` dropped

## Summary
- **Sources**: user messages and answers, 2026-12-22
- **Target**: Terax (Tauri 2, Rust, Solid), iOS tooling on macOS only
- **Goal**: device and scheme chooser plus Run and Stop in the header for iOS projects
- **Specs**: [REQUIREMENTS.md](REQUIREMENTS.md), [DESIGN.md](DESIGN.md), [TEST_SPEC.md](TEST_SPEC.md)

## Commands
- Build: `pnpm build`
- Lint: `pnpm lint`
- Unit tests: `pnpm test`, `cd src-tauri && cargo test --locked`

## Execution settings
- Version control: no commits unless the user asks
- Pausing: after each task

## Open questions
- [x] Q-1 Where does run output appear?
  Answered (2026-12-22): Status only; logs open on demand
- [x] Q-2 Which targets are listed?
  Answered (2026-12-22): Simulators and devices
- [x] Q-3 Which projects count as iOS?
  Answered (2026-12-22): Native Xcode
- [x] Q-4 What is a toolbar extension?
  Answered (2026-12-22): Built-in modules
- [x] Q-5 Where to look for the project?
  Answered (2026-12-22): "the current folder only where the user is"
- [x] Q-6 How is the scheme chosen?
  Answered (2026-12-22): Scheme chooser
- [x] Q-7 What opens for logs?
  Answered (2026-12-22): Read-only log tab
- [x] Q-8 May Xcode update signing profiles?
  Answered (2026-12-22): No, use what exists
- [x] Q-9 Controls when leaving the folder during a run?
  Answered (2026-12-22): Keep Stop visible
- [x] Q-10 Run while already running?
  Answered (2026-12-22): Restart
- [x] Q-11 Defaults: Debug only, remembered selection, booted simulator preselected, Stop quits the app, quit ends the run, palette entries, no shortcut?
  Answered (2026-12-22): Accept all

## Requirement changes
- 2026-12-22: user asked for a trailing pin that docks the floating bar into the toolbar and undocks it. The choice is remembered; in zen mode the bar floats.
- 2026-12-22: user asked to move the run controls out of the header into a floating capsule, default top right of the content area, with the drag grip on its right. Position is remembered; it stays in zen mode.
- 2026-12-22: user asked for Android support. Added `modules/runner/android/` and `toolbar/run/android/`: Gradle app detection, adb devices and AVDs (started on Run), variant chooser, install, launch and logcat. macOS only, assumed since the platform question was not answered. Not yet run on a device.
- 2026-12-22: user asked to make the runner extensible before Android. iOS moved onto a shared runner (`modules/runner/`, `toolbar/run/`); the `ios_*` commands became `runner_*`. No behavior change intended.
- 2026-12-22: scheme chooser added left of the device chooser. The choice is remembered per project and `ios_run` takes it, falling back to the project-named scheme. New command `ios_schemes`.
- 2026-12-22: user asked for logs in a floating bottom panel opened from the build status, replacing the log tab of Q-7 (AC-25 to AC-27, P4.T3, P6.T2). `ios_run` now streams build output and the app console, and stays open while the app runs, so the status shows Running and Finished. Quitting Terax ends it (AC-23). The panel keeps 1 MiB.
- 2026-12-22: user asked for search and filtering in the log panel. It is now a read-only CodeMirror view with find, a line filter, errors only, colored errors and warnings, wrap, jump to latest and clear.
- 2026-12-22: user asked to wire Run only, with a build status. Added `ios_run` (build, install, launch) with Building, Launching, Launched and Failed. The scheme is the one named like the project, else the first; no chooser yet. Stop, the log tab and exit detection are not done, so Stop is disabled. A run is not ended when Terax quits (AC-23 open).
- 2026-12-22: user asked to wire real devices. Added the `ios_devices` command (`modules/ios/`), `toolbar/ios/model.ts` and tests; deleted the mock. Covers AC-10 to AC-14 and the device parts of P3, P4.T2, P4.T4 and P5. bindings.ts was edited by hand. Nothing has been run.
- 2026-12-22: user asked for the controls to show only in an iOS project folder. Detection is now in the frontend (`toolbar/ios/detect.ts`, existing fs commands), replacing the Rust `detect.rs` and `ios_detect` planned in DESIGN.md. It affects the TC-1 parts of P3.T1, P3.T2, P4.T2 and the detection part of P5. Code and test written, not run.
- 2026-12-22: user asked for the UI with mock data first, executed one task at a time. Added P1 (Mock UI), shifted the old phases to P2..P7. The mock shows in every folder until real detection replaces it.

---

## P1: Mock UI
Objective: see and adjust the header controls with mock data before any real logic. One task at a time, pausing after each

- [~] P1.T1 Toolbar extension slot with mock Run and Stop buttons - files: `web/src/features/toolbar/registry.ts, web/src/features/toolbar/ToolbarSlot.tsx, web/src/features/toolbar/ios/IosRunControls.tsx, web/src/features/toolbar/ios/mock.ts, web/src/features/toolbar/tests/ToolbarSlot.test.tsx, web/src/features/header/Header.tsx, web/src/app/App.tsx` - refs: AC-1, AC-2, DEC-1
- [ ] P1.T2 Device chooser with mock simulators and devices, including disabled reasons - files: `web/src/features/toolbar/ios/IosRunControls.tsx, web/src/features/toolbar/ios/mock.ts` - refs: AC-10, AC-12
- [ ] P1.T3 Scheme chooser with mock schemes, shown only for two or more - files: `web/src/features/toolbar/ios/IosRunControls.tsx, web/src/features/toolbar/ios/mock.ts` - refs: AC-8
- [ ] P1.T4 Mock run status: Building, Launching, Running, Failed - files: `web/src/features/toolbar/ios/IosRunControls.tsx, web/src/features/toolbar/ios/mock.ts` - refs: AC-16, AC-17
- [ ] P1.V1 Types, lint, tests (`pnpm check-types && pnpm lint && pnpm test`)

## P2: Foundations
Objective: Fixtures wired in, device stop behaviour proven

- [ ] P2.T1 Spike on a real iPhone and a simulator: confirm SIGTERM to `devicectl ... --console` quits the app, and record sanitized `simctl`/`devicectl` JSON - files: `Agent/plans/ios-run-toolbar/fixtures/` - refs: AC-22, DEC-2
- [ ] P2.T2 Create the module skeleton and copy fixtures into the test folders - files: `src-tauri/src/modules/ios/mod.rs, src-tauri/src/modules/ios/tests/fixtures/, web/src/features/toolbar/ios/tests/fixtures/, src-tauri/src/modules/mod.rs` - refs: TC-1, TC-4
- [ ] P2.V1 Rust builds (`cd src-tauri && cargo test --locked --no-run`)

## P3: Pure Rust logic (tests first)
Objective: Detection, schemes, devices, arguments, state

- [ ] P3.T1 Write TC-1, TC-2, TC-3 (expect red) - files: `src-tauri/src/modules/ios/tests/detect.rs, src-tauri/src/modules/ios/tests/schemes.rs, src-tauri/src/modules/ios/tests/devices.rs` - refs: AC-3..AC-6, AC-8..AC-10, AC-12
- [ ] P3.T2 Implement detection, schemes and device parsing - files: `src-tauri/src/modules/ios/detect.rs, src-tauri/src/modules/ios/schemes.rs, src-tauri/src/modules/ios/devices.rs` - refs: DEC-3, DEC-4
- [ ] P3.T3 Write TC-5 and TC-6 (expect red) - files: `src-tauri/src/modules/ios/tests/run.rs, src-tauri/src/modules/ios/tests/commands_line.rs` - refs: AC-15..AC-19, AC-21, AC-22
- [ ] P3.T4 Implement the run state machine and argument lists - files: `src-tauri/src/modules/ios/run.rs, src-tauri/src/modules/ios/commands_line.rs` - refs: AC-15..AC-19
- [ ] P3.V1 Rust tests green (`cd src-tauri && cargo test --locked`)

## P4: Processes and IPC
Objective: Commands, run pipeline, stop, log tab model

- [ ] P4.T1 Write TC-7, then add graceful terminate to the process group - files: `src-tauri/src/modules/ios/tests/process.rs, src-tauri/src/modules/proc/group.rs` - refs: AC-21, AC-23
- [ ] P4.T2 Commands, pipeline, events, authorization, window and app exit cleanup - files: `src-tauri/src/modules/ios/mod.rs, src-tauri/src/lib.rs` - refs: AC-7, AC-15..AC-23, AC-27
- [ ] P4.T3 Write TC-8, then add the non-persisted RunLog tab - files: `src-tauri/crates/terax-state/src/workspace/` - refs: AC-26, TC-8
- [ ] P4.T4 Regenerate bindings - files: `web/src/core/bindings.ts` - refs: DEC-2
- [ ] P4.V1 Clippy clean (`cd src-tauri && cargo clippy --all-targets --locked -- -D warnings`)
- [ ] P4.V2 Rust tests green (`cd src-tauri && cargo test --locked`)

## P5: Toolbar model (tests first)
Objective: Registry and selection logic

- [ ] P5.T1 Write TC-4, TC-9, TC-10 and the frontend half of TC-2 (expect red) - files: `web/src/features/toolbar/tests/, web/src/features/toolbar/ios/tests/` - refs: AC-1, AC-5, AC-7, AC-9, AC-11, AC-13, AC-14, AC-24
- [ ] P5.T2 Implement the registry, model and remembered selection - files: `web/src/features/toolbar/registry.ts, web/src/features/toolbar/ios/model.ts, web/src/features/toolbar/ios/selection.ts` - refs: DEC-1, DEC-5
- [ ] P5.V1 Frontend tests green (`pnpm test`)

## P6: UI
Objective: Controls, log tab, palette

- [ ] P6.T1 Connect the controls to the model and commands, delete the mock, add all states, labels and announcements - files: `web/src/features/toolbar/ToolbarSlot.tsx, web/src/features/toolbar/ios/IosRunControls.tsx, web/src/features/header/Header.tsx, web/src/app/App.tsx` - refs: AC-2, AC-8, AC-10, AC-16, AC-17, AC-20, AC-24
- [ ] P6.T2 Read-only run log pane - files: `web/src/features/run-log/RunLogPane.tsx, web/src/features/panes/PaneContent.tsx, web/src/features/tabs/tabPresentation.tsx, web/src/app/App.tsx` - refs: AC-25..AC-27
- [ ] P6.T3 Command palette entries - files: `web/src/features/palette/actions.ts, web/src/features/palette/tests/actions.test.ts` - refs: AC-28
- [ ] P6.T4 Document the module and extension slot - files: `TERAX.md` - refs: DEC-1, DEC-2
- [ ] P6.V1 Types, lint, tests (`pnpm check-types && pnpm lint && pnpm test`)

## P7: Acceptance
Objective: Real runs

- [ ] P7.T1 Manual on a simulator: run, status phases, log tab, restart, stop, build failure, leave folder, quit Terax - files: `-` - refs: AC-15..AC-18, AC-21..AC-27
- [ ] P7.T2 Manual on a physical iPhone: run, stop, signing failure, locked device - files: `-` - refs: AC-12, AC-19, AC-22
- [ ] P7.T3 Manual with Command Line Tools selected, or a stubbed xcrun: Xcode required message - files: `-` - refs: AC-20
- [ ] P7.V1 Full suite green (`pnpm test && cd src-tauri && cargo test --locked`)
- [ ] P7.V2 Lint clean (`pnpm lint && cd src-tauri && cargo clippy --all-targets --locked -- -D warnings`)

---

## Log
- 2026-12-22 12:12 · Plan approved by user
- 2026-12-22 12:12 · P1.T1 started
- 2026-12-22 · P1.T1 and P1.T2 code written, not verified (user asked not to run anything). ToolbarSlot test not written yet. Neither is marked done.
