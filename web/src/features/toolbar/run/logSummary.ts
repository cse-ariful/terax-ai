import { severity } from "@/features/toolbar/run/logFilter";

export type LogSummary = {
  errors: number;
  warnings: number;
  /** The latest line that says how far the run is. */
  detail: string;
  /** Explains a failure better than an exit status does. */
  firstError: string;
};

export const EMPTY_SUMMARY: LogSummary = {
  errors: 0,
  warnings: 0,
  detail: "",
  firstError: "",
};

const LINE_LIMIT = 1024;
const DETAIL_LIMIT = 90;

// What RunXcodeApp treats as progress: tool milestones and xcodebuild steps.
const PROGRESS =
  /^(?:\*\* |Launching lib\/|Running Gradle task|Running Xcode build|Running pod install|Xcode build done|Syncing files|Installing build|Reloaded |Restarted application|Performing hot|> Task :|BUILD SUCCESSFUL|BUILD FAILED|Installed on|Resolve Package Graph|Fetching|Resolved source packages)/;
const STEP =
  /^(SwiftCompile|CompileSwift|CompileSwiftSources|CompileC|Ld|CodeSign|CompileAssetCatalog|CompileStoryboard|CompileXIB|LinkStoryboards|ProcessInfoPlistFile|SwiftEmitModule|SwiftDriver|CopySwiftLibs|GenerateDSYMFile|ProcessProductPackaging|PhaseScriptExecution|Copy|CpResource|Touch|Validate|RegisterExecutionPolicyException)(?= |$)/;

function progress(line: string): string | undefined {
  if (PROGRESS.test(line)) return line.slice(0, DETAIL_LIMIT);
  const step = STEP.exec(line)?.[1];
  if (!step) return;
  const path = line
    .split(" ")
    .reverse()
    .find((part) => part.includes("/"));
  const file = path?.split("/").filter(Boolean).pop();
  return file ? `${step} ${file}` : step;
}

/** Follows a run's output as it arrives. */
export function createLogSummary() {
  let partial = "";
  const summary = { ...EMPTY_SUMMARY };
  return (chunk: string): LogSummary => {
    const lines = (partial + chunk).split(/\r\n?|\n/);
    partial = (lines.pop() ?? "").slice(0, LINE_LIMIT);
    for (const full of lines) {
      const line = full.slice(0, LINE_LIMIT);
      const level = severity(line);
      if (level === "error") {
        summary.errors += 1;
        summary.firstError ||= line.trim();
      } else if (level === "warning") summary.warnings += 1;
      summary.detail = progress(line) ?? summary.detail;
    }
    return { ...summary };
  };
}
