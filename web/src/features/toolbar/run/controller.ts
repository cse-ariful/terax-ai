import { commands, type RunDevice, type RunPlatform } from "@/core/commands";
import type { ToolbarContext } from "@/features/toolbar/registry";
import { createListing } from "@/features/toolbar/run/listing";
import {
  logTarget,
  RUN_LOG,
  setLogTarget,
} from "@/features/toolbar/run/logTarget";
import {
  devicesFor,
  groupDevices,
  PLATFORM_LABEL,
  pickDevice,
} from "@/features/toolbar/run/model";
import { projectFiles } from "@/features/toolbar/run/projectFiles";
import { type Detection, detectProject } from "@/features/toolbar/run/runners";
import {
  type RunStatus,
  run,
  startRun,
  stopRun,
} from "@/features/toolbar/run/session";
import { createEffect, createMemo, createSignal, onSettled } from "solid-js";

/** Where the choice of a device or target is remembered. */
const storageKey = (runner: string, choice: string, project: string) =>
  `terax.toolbar.${runner}.${choice}:${project}`;

/** Phases of a run in progress. Otherwise the button reads "Run". */
const PHASE_LABEL: Partial<Record<RunStatus["phase"], string>> = {
  building: "Building",
  launching: "Launching",
  running: "Running",
  stopping: "Stopping",
};

export type RunController = ReturnType<typeof createRunController>;

/** The state the header button and the panel section share. */
export function createRunController(props: ToolbarContext) {
  const [picked, setPicked] = createSignal<{ path?: string; id: string }>();
  const [found, setFound] = createSignal<Detection | null>(null);
  const logOpen = () => logTarget() === RUN_LOG;
  const setLogOpen = (open: boolean) =>
    setLogTarget(open ? RUN_LOG : undefined);
  const [focused, setFocused] = createSignal(0);
  const project = () => found()?.project;
  // A run stays on screen after its folder is left.
  const runner = () => found()?.runner ?? run()?.runner;
  const target = () => runner()?.target ?? { one: "Target", many: "Targets" };
  const busy = () => {
    const phase = run()?.phase;
    return (
      phase === "building" || phase === "launching" || phase === "stopping"
    );
  };
  const inProgress = () => busy() || run()?.phase === "running";
  const runLabel = () => {
    const phase = run()?.phase;
    return (phase && PHASE_LABEL[phase]) || "Run";
  };
  const toggleLog = () => setLogOpen(!logOpen());
  /** The start time of the run whose failure was dismissed. */
  const [dismissed, setDismissed] = createSignal<number>();
  const reloadable = () =>
    run()?.phase === "running" && !!run()?.runner.reloadable;
  // A failure explains itself in the log, so show it.
  createEffect(
    () => run()?.phase,
    (phase) => {
      if (phase === "failed") setLogOpen(true);
    },
    { defer: true },
  );
  const projectPath = createMemo(() => project()?.path);
  /** The run to report: one in progress, or this project's last one. */
  const status = () => {
    const current = run();
    return current && (inProgress() || current.project === projectPath())
      ? current
      : undefined;
  };

  const deviceList = createListing<RunDevice>();
  const listedDevices = () => deviceList.at(runner()?.id);
  const devices = () => {
    const items = listedDevices()?.items;
    return items && devicesFor(items, project()?.platforms);
  };
  const platforms = () => project()?.platforms ?? [];

  const remembered = () => {
    const path = projectPath();
    const choice = picked();
    if (choice && (!path || choice.path === path)) return choice.id;
    const kind = runner()?.id;
    return kind && path
      ? (localStorage.getItem(storageKey(kind, "device", path)) ?? undefined)
      : undefined;
  };
  const selected = () =>
    pickDevice(devices() ?? [], remembered(), runner()?.prefers);
  // The open tab, until then the selected device's.
  const [pickedTab, setPickedTab] = createSignal<RunPlatform>();
  const tab = () => {
    const open = pickedTab();
    if (open && platforms().includes(open)) return open;
    return selected()?.platform ?? platforms()[0];
  };
  const groups = createMemo(() => {
    const shown = tab();
    const all = devices() ?? [];
    return groupDevices(
      shown ? all.filter((device) => device.platform === shown) : all,
    );
  });
  const listMessage = () => {
    const shown = tab();
    const none = shown ? `No ${PLATFORM_LABEL[shown]} devices` : "No devices";
    return listedDevices()?.error ?? (devices() ? none : "Loading devices...");
  };
  const choose = (id: string) => {
    const path = projectPath();
    const kind = runner()?.id;
    setPicked({ path, id });
    if (kind && path)
      localStorage.setItem(storageKey(kind, "device", path), id);
  };

  const targetList = createListing<string>();
  const [pickedTarget, setPickedTarget] = createSignal<{
    path: string;
    name: string;
  }>();
  const targets = () => targetList.at(projectPath())?.items ?? [];
  const targetKey = (path: string) =>
    storageKey(runner()?.id ?? "", target().one.toLowerCase(), path);
  const selectedTarget = () => {
    const path = projectPath();
    if (!path) return undefined;
    const choice = pickedTarget();
    const kept =
      choice?.path === path
        ? choice.name
        : (localStorage.getItem(targetKey(path)) ?? undefined);
    const names = targets();
    // Until the list arrives, the remembered one stands.
    return kept && (!names.length || names.includes(kept)) ? kept : names[0];
  };
  const chooseTarget = (name: string) => {
    const path = projectPath();
    if (!path) return;
    setPickedTarget({ path, name });
    localStorage.setItem(targetKey(path), name);
  };
  const targetMessage = () => {
    const listed = targetList.at(projectPath());
    const many = target().many.toLowerCase();
    return listed?.error ?? (listed ? `No ${many}` : `Loading ${many}...`);
  };

  const refreshDevices = () => {
    const kind = runner()?.id;
    if (!kind) return;
    void deviceList.load(
      kind,
      () => commands.runnerDevices(kind),
      () => runner()?.id,
    );
  };
  const refreshTargets = () => {
    const current = found();
    if (!current) return;
    const { path, project } = current.project;
    void targetList.load(
      path,
      () => commands.runnerTargets(current.runner.id, { path, project }),
      projectPath,
    );
  };
  createEffect(projectPath, (path) => {
    if (!path) return;
    refreshDevices();
    if (runner()?.eagerTargets) refreshTargets();
  });

  const start = () => {
    const current = found();
    const device = selected();
    if (current && device)
      void startRun(current.runner, current.project, device, selectedTarget());
  };

  // A project can be generated while the folder stays the same.
  onSettled(() => {
    const rescan = () => setFocused((count) => count + 1);
    window.addEventListener("focus", rescan);
    return () => window.removeEventListener("focus", rescan);
  });

  createEffect(
    () => ({
      folder: props.folder,
      workspace: props.workspace,
      focused: focused(),
    }),
    ({ folder, workspace }) => {
      let current = true;
      const apply = (next: Detection | null) => {
        if (current) setFound(next);
      };
      if (!folder || workspace?.kind === "wsl") apply(null);
      else {
        detectProject(folder, projectFiles(workspace)).then(apply, () =>
          apply(null),
        );
      }
      return () => {
        current = false;
      };
    },
  );

  const canStart = () => !!project() && !!selected();
  /** The one button: stops a run in progress, else starts one. */
  const toggleRun = () => {
    if (inProgress()) void stopRun();
    else start();
  };

  return {
    project,
    status,
    target,
    busy,
    inProgress,
    runLabel,
    reloadable,
    logOpen,
    setLogOpen,
    toggleLog,
    dismissed,
    setDismissed,
    start,
    platforms,
    devices,
    selected,
    tab,
    setPickedTab,
    groups,
    listMessage,
    choose,
    refreshDevices,
    devicesBusy: deviceList.busy,
    targets,
    selectedTarget,
    chooseTarget,
    targetMessage,
    refreshTargets,
    targetsBusy: targetList.busy,
    canStart,
    toggleRun,
  };
}
