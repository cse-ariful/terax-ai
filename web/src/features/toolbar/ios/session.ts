import { commands, type IosDevice, type IosRunEvent } from "@/core/commands";
import type { IosProject } from "@/features/toolbar/ios/detect";
import { createLogBuffer } from "@/features/toolbar/ios/logBuffer";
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
  project: string;
  error?: string;
};

// Module state: the run outlives the toolbar, which unmounts in zen mode.
export const runLog = createLogBuffer();
const [run, setRun] = createSignal<RunStatus>();
export { run };

let latest = 0;
let preparing = false;
/** The run that Stop was last pressed for. */
let stopped = 0;

export async function startRun(
  target: IosProject,
  device: IosDevice,
  scheme?: string,
) {
  if (preparing) return;
  preparing = true;
  const id = ++latest;
  let settled = false;
  const report = (phase: RunStatus["phase"], error?: string) => {
    if (id !== latest) return;
    preparing = phase === "building" || phase === "launching";
    setRun({ phase, project: target.path, error });
  };

  runLog.clear();
  report("building");
  const events = new Channel<IosRunEvent>();
  events.onmessage = (event) => {
    // A newer run owns the log, even while this one is still winding down.
    if (id !== latest) return;
    if (event.kind === "output") runLog.push(event.text);
    else if (!settled && stopped !== id) report(event.phase);
  };

  const reportStopped = () => {
    if (id !== latest) return;
    runLog.push("\nStopped\n");
    report("stopped");
  };

  try {
    await commands.iosRun(
      target.path,
      target.project,
      device.udid,
      device.kind === "simulator",
      scheme ?? null,
      events,
    );
    settled = true;
    if (stopped === id) reportStopped();
    else report("finished");
  } catch (error) {
    settled = true;
    if (stopped === id) return reportStopped();
    if (id !== latest) return;
    runLog.push(`\nRun failed: ${String(error)}\n`);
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
    await commands.iosStop();
  } catch (error) {
    stopped = 0;
    setRun(current);
    toast("Could not stop", { description: String(error) });
  }
}
