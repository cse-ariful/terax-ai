import { commands, type RunDevice, type RunEvent } from "@/core/commands";
import { createLogBuffer } from "@/features/toolbar/run/logBuffer";
import {
  createLogSummary,
  EMPTY_SUMMARY,
} from "@/features/toolbar/run/logSummary";
import { runTarget, setLogTarget } from "@/features/toolbar/run/logTarget";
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
  /** What was started, to list and restart it after its folder is left. */
  app: DetectedProject;
  error?: string;
  startedAt: number;
  /** Set once the run is over. */
  endedAt?: number;
};

export type Run = {
  status: RunStatus;
  summary: ReturnType<ReturnType<typeof createLogSummary>>;
};

export const isActive = (status?: RunStatus) =>
  status !== undefined && status.endedAt === undefined;

// Module state, by app path: a run outlives the controls that show it.
const current = new Map<string, Run>();
const logs = new Map<string, ReturnType<typeof createLogBuffer>>();
const starts = new Map<string, number>();
/** Apps whose build has not launched yet. */
const preparing = new Set<string>();
/** The start that Stop was last pressed for. */
const stopped = new Map<string, number | undefined>();
const [runs, setRuns] = createSignal<ReadonlyMap<string, Run>>(new Map());

export { runs };

const publish = () => setRuns(new Map(current));

export function runLog(id: string) {
  let log = logs.get(id);
  if (!log) {
    log = createLogBuffer();
    logs.set(id, log);
  }
  return log;
}

/** Builds and launches the app, beside any other that is running. */
export async function startRun(
  runner: Runner,
  app: DetectedProject,
  device: RunDevice,
  target?: string,
) {
  const id = app.path;
  if (preparing.has(id)) return;
  preparing.add(id);
  const start = (starts.get(id) ?? 0) + 1;
  starts.set(id, start);
  // A newer run of the app owns the status and the log.
  const latest = () => starts.get(id) === start;
  let settled = false;
  const startedAt = Date.now();
  const summarize = createLogSummary();
  const log = runLog(id);
  const write = (text: string) => {
    log.push(text);
    const entry = current.get(id);
    if (!entry) return;
    current.set(id, { status: entry.status, summary: summarize(text) });
    publish();
  };
  const report = (phase: RunStatus["phase"], error?: string) => {
    if (!latest()) return;
    if (phase !== "building" && phase !== "launching") preparing.delete(id);
    const over =
      phase === "stopped" || phase === "finished" || phase === "failed";
    const endedAt = over ? Date.now() : undefined;
    current.set(id, {
      status: { phase, runner, app, error, startedAt, endedAt },
      summary: current.get(id)?.summary ?? EMPTY_SUMMARY,
    });
    publish();
    // A failure explains itself in the log, so show it.
    if (phase === "failed") setLogTarget(runTarget(id));
  };

  log.clear();
  current.delete(id);
  report("building");
  const events = new Channel<RunEvent>();
  events.onmessage = (event) => {
    if (!latest()) return;
    if (event.kind === "output") write(event.text);
    else if (!settled && stopped.get(id) !== start) report(event.phase);
  };

  const reportStopped = () => {
    if (!latest()) return;
    write("\nStopped\n");
    report("stopped");
  };

  try {
    await commands.runnerRun(
      runner.id,
      id,
      {
        project: { path: app.path, project: app.project },
        device: device.id,
        isVirtual: device.isVirtual,
        target: target ?? null,
      },
      events,
    );
    settled = true;
    if (stopped.get(id) === start) reportStopped();
    else report("finished");
  } catch (error) {
    settled = true;
    if (stopped.get(id) === start) return reportStopped();
    if (!latest()) return;
    write(`\nRun failed: ${String(error)}\n`);
    report("failed", String(error));
    toast(`${app.name} failed`, { description: String(error) });
  }
}

/** Ends the build and quits the app. The run reports "stopped" once it has. */
export async function stopRun(id: string) {
  const entry = current.get(id);
  if (!entry || !isActive(entry.status)) return;
  stopped.set(id, starts.get(id));
  current.set(id, {
    ...entry,
    status: { ...entry.status, phase: "stopping" },
  });
  publish();
  try {
    await commands.runnerStop(id);
  } catch (error) {
    stopped.delete(id);
    current.set(id, entry);
    publish();
    toast("Could not stop", { description: String(error) });
  }
}

/** Hot reloads the running app, or restarts it. The log shows the outcome. */
export async function reloadRun(id: string, restart: boolean) {
  try {
    await commands.runnerReload(id, restart);
  } catch (error) {
    toast(restart ? "Could not restart" : "Could not reload", {
      description: String(error),
    });
  }
}
