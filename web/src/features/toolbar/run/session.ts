import { commands, type RunDevice, type RunEvent } from "@/core/commands";
import { createLogBuffer } from "@/features/toolbar/run/logBuffer";
import {
  createLogSummary,
  EMPTY_SUMMARY,
} from "@/features/toolbar/run/logSummary";
import type { DetectedProject, Runner } from "@/features/toolbar/run/runner";
import { toast } from "@/ui/toast";
import { Channel } from "@tauri-apps/api/core";
import { createSignal } from "solid-js";

export type RunStatus = {
  phase:
    | "building"
    | "launching"
    | "running"
    | "stopping"
    | "stopped"
    | "finished"
    | "failed";
  runner: Runner;
  project: string;
  error?: string;
  startedAt: number;
  /** Set once the run is over. */
  endedAt?: number;
};

// Module state: the run outlives the controls that show it.
export const runLog = createLogBuffer();
const [run, setRun] = createSignal<RunStatus>();
const [runSummary, setRunSummary] = createSignal(EMPTY_SUMMARY);

export { run, runSummary };

let latest = 0;
let preparing = false;
/** The run that Stop was last pressed for. */
let stopped = 0;

export async function startRun(
  runner: Runner,
  project: DetectedProject,
  device: RunDevice,
  target?: string,
) {
  if (preparing) return;
  preparing = true;
  const id = ++latest;
  let settled = false;
  const startedAt = Date.now();
  const summarize = createLogSummary();
  const write = (text: string) => {
    runLog.push(text);
    setRunSummary(summarize(text));
  };
  const report = (phase: RunStatus["phase"], error?: string) => {
    if (id !== latest) return;
    preparing = phase === "building" || phase === "launching";
    const over =
      phase === "stopped" || phase === "finished" || phase === "failed";
    const endedAt = over ? Date.now() : undefined;
    setRun({
      phase,
      runner,
      project: project.path,
      error,
      startedAt,
      endedAt,
    });
  };

  runLog.clear();
  setRunSummary(EMPTY_SUMMARY);
  report("building");
  const events = new Channel<RunEvent>();
  events.onmessage = (event) => {
    // A newer run owns the log, even while this one is still winding down.
    if (id !== latest) return;
    if (event.kind === "output") write(event.text);
    else if (!settled && stopped !== id) report(event.phase);
  };

  const reportStopped = () => {
    if (id !== latest) return;
    write("\nStopped\n");
    report("stopped");
  };

  try {
    await commands.runnerRun(
      runner.id,
      {
        project: { path: project.path, project: project.project },
        device: device.id,
        isVirtual: device.isVirtual,
        target: target ?? null,
      },
      events,
    );
    settled = true;
    if (stopped === id) reportStopped();
    else report("finished");
  } catch (error) {
    settled = true;
    if (stopped === id) return reportStopped();
    if (id !== latest) return;
    write(`\nRun failed: ${String(error)}\n`);
    report("failed", String(error));
    toast("Run failed", { description: String(error) });
  }
}

/** Ends the build and quits the app. The run reports "stopped" once it has. */
export async function stopRun() {
  const current = run();
  if (!current) return;
  stopped = latest;
  setRun({ ...current, phase: "stopping" });
  try {
    await commands.runnerStop();
  } catch (error) {
    stopped = 0;
    setRun(current);
    toast("Could not stop", { description: String(error) });
  }
}

/** Hot reloads the running app, or restarts it. The log shows the outcome. */
export async function reloadRun(restart: boolean) {
  try {
    await commands.runnerReload(restart);
  } catch (error) {
    toast(restart ? "Could not restart" : "Could not reload", {
      description: String(error),
    });
  }
}
