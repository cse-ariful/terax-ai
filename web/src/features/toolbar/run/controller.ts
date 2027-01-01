import {
  commands,
  type RunDevice,
  type RunKind,
  type RunPlatform,
} from "@/core/commands";
import { createListing } from "@/features/toolbar/run/listing";
import { EMPTY_SUMMARY } from "@/features/toolbar/run/logSummary";
import {
  logTarget,
  runTarget,
  setLogTarget,
} from "@/features/toolbar/run/logTarget";
import {
  devicesFor,
  groupDevices,
  PLATFORM_LABEL,
  pickDevice,
} from "@/features/toolbar/run/model";
import type { ProjectItem } from "@/features/toolbar/run/projects";
import {
  isActive,
  reloadRun,
  runs,
  startRun,
  stopRun,
} from "@/features/toolbar/run/session";
import { createEffect, createMemo, createSignal } from "solid-js";

/** Where the choice of a device or target is remembered. */
const storageKey = (runner: string, choice: string, project: string) =>
  `terax.toolbar.${runner}.${choice}:${project}`;

export type RunController = ReturnType<typeof createRunController>;

/** One device list for each kind of project, shared by its apps. */
export type DeviceLists = Record<
  RunKind,
  ReturnType<typeof createListing<RunDevice>>
>;

/** The state behind an app's section in the panel. */
export function createRunController(
  item: () => ProjectItem,
  lists: DeviceLists,
) {
  const [picked, setPicked] = createSignal<{ path?: string; id: string }>();
  const id = () => item().id;
  const found = () => item().app;
  const project = () => found()?.project;
  const runner = () => found()?.runner;
  const target = () => runner()?.target ?? { one: "Target", many: "Targets" };
  const status = () => runs().get(id())?.status;
  const summary = () => runs().get(id())?.summary ?? EMPTY_SUMMARY;
  const busy = () => {
    const phase = status()?.phase;
    return (
      phase === "building" || phase === "launching" || phase === "stopping"
    );
  };
  const inProgress = () => isActive(status());
  const logOpen = () => logTarget() === runTarget(id());
  const setLogOpen = (open: boolean) =>
    setLogTarget(open ? runTarget(id()) : undefined);
  const toggleLog = () => setLogOpen(!logOpen());
  /** The start time of the run whose failure was dismissed. */
  const [dismissed, setDismissed] = createSignal<number>();
  const reloadable = () =>
    status()?.phase === "running" && !!status()?.runner.reloadable;
  const projectPath = createMemo(() => project()?.path);

  const listedDevices = () => {
    const kind = runner()?.id;
    return kind && lists[kind].at(kind);
  };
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
    void lists[kind].load(
      kind,
      () => commands.runnerDevices(kind),
      () => kind,
    );
  };
  const devicesBusy = () => {
    const kind = runner()?.id;
    return !!kind && lists[kind].busy();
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

  const canStart = () => !!project() && !!selected();
  const stop = () => void stopRun(id());
  /** The one button: stops a run in progress, else starts one. */
  const toggleRun = () => {
    if (inProgress()) stop();
    else start();
  };
  const reload = (restart: boolean) => void reloadRun(id(), restart);

  return {
    item,
    id,
    project,
    status,
    summary,
    target,
    busy,
    inProgress,
    reloadable,
    reload,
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
    devicesBusy,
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
