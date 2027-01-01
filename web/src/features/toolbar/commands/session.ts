import { commands } from "@/core/commands";
import { resolveFolder } from "@/features/toolbar/commands/folder";
import {
  type ProjectCommand,
  stripAnsi,
} from "@/features/toolbar/commands/model";
import { createLogBuffer } from "@/features/toolbar/run/logBuffer";
import { toast } from "@/ui/toast";
import { Channel } from "@tauri-apps/api/core";
import { createSignal } from "solid-js";

export type CommandStatus = {
  phase: "running" | "stopping" | "finished" | "failed" | "stopped";
  /** What was started, to list and restart it after its folder is left. */
  command: ProjectCommand;
  root: string;
  startedAt: number;
  endedAt?: number;
  message?: string;
};

export const isActive = (status?: CommandStatus) =>
  status?.phase === "running" || status?.phase === "stopping";

// Module state: a command outlives the list that shows it.
const current = new Map<string, CommandStatus>();
const logs = new Map<string, ReturnType<typeof createLogBuffer>>();
const starts = new Map<string, number>();
const [statuses, setStatuses] = createSignal<
  ReadonlyMap<string, CommandStatus>
>(new Map());

export { statuses };

const publish = () => setStatuses(new Map(current));

export function commandLog(id: string) {
  let log = logs.get(id);
  if (!log) {
    log = createLogBuffer();
    logs.set(id, log);
  }
  return log;
}

/** Settles when a command's process is gone. */
const processes = new Map<string, Promise<unknown>>();

/** Runs the command, ending an earlier run of it first. */
export async function startCommand(command: ProjectCommand, root: string) {
  const { id } = command;
  const start = (starts.get(id) ?? 0) + 1;
  starts.set(id, start);
  // A newer start owns the status and the log.
  const latest = () => starts.get(id) === start;
  const earlier = processes.get(id);
  if (earlier) {
    // The new run would find the port of a server still held.
    void stopCommand(id);
    await earlier.catch(() => {});
    if (!latest()) return;
  }
  const log = commandLog(id);
  log.clear();
  const startedAt = Date.now();
  const report = (phase: CommandStatus["phase"], message?: string) => {
    if (!latest()) return;
    const endedAt = phase === "running" ? undefined : Date.now();
    current.set(id, { phase, command, root, startedAt, endedAt, message });
    publish();
  };

  report("running");
  const output = new Channel<string>();
  output.onmessage = (text) => {
    if (latest()) log.push(stripAnsi(text));
  };
  try {
    const cwd = await resolveFolder(root, command.folder);
    if (!latest()) return;
    const exit = commands.runnerCommandRun(id, command.command, cwd, output);
    processes.set(id, exit);
    const code = await exit.finally(() => {
      if (processes.get(id) === exit) processes.delete(id);
    });
    if (code === null) report("stopped");
    else if (code === 0) report("finished");
    else {
      if (latest()) log.push(`\nExited with status ${code}\n`);
      report("failed", `Exited with status ${code}`);
    }
  } catch (error) {
    if (latest()) log.push(`\n${String(error)}\n`);
    report("failed", String(error));
  }
}

/** Ends the command and what it started. It reports "stopped" once it has. */
export async function stopCommand(id: string) {
  const status = current.get(id);
  if (status?.phase !== "running") return;
  current.set(id, { ...status, phase: "stopping" });
  publish();
  try {
    await commands.runnerCommandStop(id);
  } catch (error) {
    current.set(id, status);
    publish();
    toast("Could not stop", { description: String(error) });
  }
}

/** Stops a deleted command and forgets its output. */
export function forgetCommand(id: string) {
  void stopCommand(id);
  starts.set(id, (starts.get(id) ?? 0) + 1);
  current.delete(id);
  logs.delete(id);
  publish();
}
