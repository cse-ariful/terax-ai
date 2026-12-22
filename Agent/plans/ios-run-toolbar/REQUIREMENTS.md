# Requirements: iOS run controls in the toolbar

## Sources
- S1: user message 2026-12-22 (toolbar extensions; device chooser, Run, Stop for iOS projects)
- S2: user answers 2026-12-22, recorded in PLAN.md as Q-1 to Q-11

## Requirements

### REQ-1 Toolbar extension slot
Source: S1; Q-4
- AC-1 Given a built-in toolbar extension that does not apply, when the toolbar renders, then it takes no space and starts no process.
- AC-2 Given an extension applies, then its controls sit in the header before search, and stay usable in the compact header.

### REQ-2 iOS project detection (macOS, local environment only)
Source: S1; Q-3, Q-5
- AC-3 Given the current folder (the one the explorer shows) directly contains an `.xcworkspace` or `.xcodeproj` that targets iOS, then the iOS controls show.
- AC-4 Parents and subfolders are never searched.
- AC-5 A macOS-only project, a bare `Package.swift`, a WSL environment, Windows or Linux shows no controls.
- AC-6 A workspace wins over a project. Among several of the same kind, the one named like the folder wins, else the first by name, ignoring case.
- AC-7 Detection reads files only. It reruns when the current folder changes and when the window regains focus.

### REQ-3 Scheme chooser
Source: Q-6
- AC-8 The chooser appears only with two or more app schemes. With one, that scheme is used.
- AC-9 The default is the remembered scheme, else the one named like the project, else the first by name. The choice is remembered per project across restarts.

### REQ-4 Device chooser
Source: Q-2, Q-11
- AC-10 It lists available iOS simulators (grouped by OS) and paired physical iPhones and iPads. No watch, TV or Vision devices.
- AC-11 The default is the remembered device if usable, else a booted simulator, else the newest-OS iPhone simulator, else a usable physical device.
- AC-12 A physical device that is unreachable, has Developer Mode off, or runs below iOS 17 is shown disabled with the reason.
- AC-13 With no usable device, Run is disabled and the chooser says "No devices".
- AC-14 The list refreshes when the chooser opens. A selection that disappeared falls back per AC-11.

### REQ-5 Run
Source: Q-1, Q-8, Q-10, Q-11
- AC-15 Run builds the Debug configuration with the chosen scheme and device, installs and launches. On a simulator it boots it and opens Simulator first.
- AC-16 The toolbar shows Building, then Launching, then Running. When the app exits by itself the status clears.
- AC-17 A failed build, install or launch shows Failed until the next Run or a project change.
- AC-18 Run while a run is active stops it, then starts a fresh one. Late events from the old run are ignored.
- AC-19 Signing uses the project's settings. `-allowProvisioningUpdates` is never passed.
- AC-20 If Xcode is missing (or only Command Line Tools are installed), Run is disabled and says Xcode is required.

### REQ-6 Stop
Source: S1, Q-9, Q-11
- AC-21 Stop during Building or Launching ends every child process and returns to idle.
- AC-22 Stop while Running quits the app on the simulator or device.
- AC-23 Quitting Terax or closing the window ends its run.
- AC-24 While a run is active the controls stay visible, labelled with the project name, even after leaving the folder or switching space. One run per window.

### REQ-7 Log tab
Source: Q-7
- AC-25 Clicking the status opens one read-only tab with the build output and the app console, following live, searchable and copyable.
- AC-26 The tab is reused across runs, cleared when a new run starts, and not restored after restart.
- AC-27 The log keeps the newest 4 MiB and says when older output was dropped.

### REQ-8 Command palette
Source: Q-11
- AC-28 "Run iOS app" and "Stop iOS app" appear only when they would do something. No new keyboard shortcut.

## Non-functional requirements
- No new dependency. No process runs unless an iOS project is detected (TERAX.md quality bar).
- Processes are started with argument lists, never through a shell. The project folder must be authorized in the workspace registry.
- Icon buttons have labels and tooltips; status changes are announced to screen readers.
- macOS 13 or later (app minimum); physical devices need iOS 17 or later (`devicectl`).

## Checklist sections that do not apply
Roles and permissions, offline sync, data migration, notifications, analytics, localization (app is English only), feature flag (no framework in the project).

## Out of scope
Release or custom configurations, tests, debugger, clean, wireless pairing setup, Flutter and React Native, user-defined or third-party extensions, keyboard shortcuts, parsed error list.

## Definition of done
`pnpm lint`, `pnpm check-types`, `pnpm test`, clippy and Rust tests pass; a manual run on a simulator and on a physical iPhone succeeds.
