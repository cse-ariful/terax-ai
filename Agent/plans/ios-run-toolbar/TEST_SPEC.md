# Test spec: iOS run controls

Examples live in `fixtures/` and are **not yet confirmed** by the user. Rust tests copy them into `src-tauri/src/modules/ios/tests/fixtures/`, Vitest into `web/src/features/toolbar/ios/tests/fixtures/`.

## Test cases
| TC | Covers | Layer | Examples | Target |
|---|---|---|---|---|
| TC-1 | AC-3 to AC-6 | Rust unit | EX-1..EX-7 | `ios/tests/detect.rs` |
| TC-2 | AC-8, AC-9 | Rust unit and Vitest | EX-8..EX-12 | `ios/tests/schemes.rs`, `toolbar/ios/tests/model.test.ts` |
| TC-3 | AC-10, AC-12 | Rust unit | EX-18..EX-20, recorded `simctl`/`devicectl` JSON with fake ids | `ios/tests/devices.rs` |
| TC-4 | AC-11, AC-13, AC-14 | Vitest | EX-13..EX-17 | `toolbar/ios/tests/model.test.ts` |
| TC-5 | AC-16 to AC-18, AC-21, AC-22 | Rust unit | EX-21..EX-27 | `ios/tests/run.rs` |
| TC-6 | AC-15, AC-19 | Rust unit | argument lists; asserts no shell and no `-allowProvisioningUpdates` | `ios/tests/commands_line.rs` |
| TC-7 | AC-21, AC-23 | Rust integration (unix) | stop ends a child and its grandchild | `ios/tests/process.rs` |
| TC-8 | AC-26 | Rust unit | `RunLog` tab is single and not persisted | `terax-state/src/workspace/tests/` |
| TC-9 | AC-1, AC-2, AC-24, AC-28 | Vitest | unavailable renders nothing; controls stay while active | `toolbar/tests/`, `palette/tests/actions.test.ts` |
| TC-10 | AC-5, AC-7 | Vitest | non-macOS and WSL never invoke detection; root change reruns it | `toolbar/ios/tests/` |

## Manual checks
AC-15, AC-16, AC-20, AC-22, AC-23, AC-25, AC-27: PLAN.md phase P7.

## Traceability
| REQ | AC | TC | Status |
|---|---|---|---|
| REQ-1 | AC-1, AC-2 | TC-9 | - |
| REQ-2 | AC-3 to AC-7 | TC-1, TC-10 | - |
| REQ-3 | AC-8, AC-9 | TC-2 | - |
| REQ-4 | AC-10 to AC-14 | TC-3, TC-4 | - |
| REQ-5 | AC-15 to AC-20 | TC-5, TC-6, manual | - |
| REQ-6 | AC-21 to AC-24 | TC-5, TC-7, TC-9, manual | - |
| REQ-7 | AC-25 to AC-27 | TC-8, manual | - |
| REQ-8 | AC-28 | TC-9 | - |
