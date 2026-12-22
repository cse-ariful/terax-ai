export type LogFilter = { text: string; errorsOnly: boolean };

// xcodebuild writes "error:" and "** BUILD FAILED **", Swift writes "Fatal error:".
// Kotlin starts errors with "e:", Gradle with "FAILURE:", logcat with "E/".
const ERROR =
  /\berror:|\*\* [A-Z ]+ FAILED \*\*|^Run failed:|due to uncaught exception|^(?:e: |[EF]\/|FAILURE: |BUILD FAILED)/i;
const WARNING = /\bwarning:|^(?:w: |W\/)/i;

export function severity(line: string): "error" | "warning" | undefined {
  if (ERROR.test(line)) return "error";
  if (WARNING.test(line)) return "warning";
}

/** Feeds chunks through the filter. An unfinished line waits for its end. */
export function createLineFilter({ text, errorsOnly }: LogFilter) {
  const needle = text.toLowerCase();
  let partial = "";
  return (chunk: string) => {
    const clean = chunk.replace(/\r\n?/g, "\n");
    if (!needle && !errorsOnly) return clean;
    const lines = (partial + clean).split("\n");
    partial = lines.pop() ?? "";
    let kept = "";
    for (const line of lines) {
      if (errorsOnly && severity(line) !== "error") continue;
      if (line.toLowerCase().includes(needle)) kept += `${line}\n`;
    }
    return kept;
  };
}
