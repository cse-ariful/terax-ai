import { commands, type RunDevice, type RunPlatform } from "@/core/commands";
import { DockableBar } from "@/features/toolbar/DockableBar";
import type { ToolbarContext } from "@/features/toolbar/registry";
import { createListing } from "@/features/toolbar/run/listing";
import {
  devicesFor,
  groupDevices,
  PLATFORM_LABEL,
  pickDevice,
} from "@/features/toolbar/run/model";
import { PlatformTabs } from "@/features/toolbar/run/PlatformTabs";
import { projectFiles } from "@/features/toolbar/run/projectFiles";
import { type Detection, detectProject } from "@/features/toolbar/run/runners";
import {
  type RunStatus,
  reloadRun,
  run,
  startRun,
  stopRun,
} from "@/features/toolbar/run/session";
import { Button } from "@/ui/button";
import { Icon } from "@/ui/Icon";
import { MenuItem, MenuLabel, MenuSeparator } from "@/ui/menu-items";
import { DropdownMenu } from "@/ui/menu-popup";
import {
  ArrowDown01Icon,
  FlashIcon,
  Layers01Icon,
  PlayIcon,
  Refresh01Icon,
  RotateClockwiseIcon,
  SmartPhone01Icon,
  StopIcon,
} from "@hugeicons/core-free-icons";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Loading,
  lazy,
  onCleanup,
  onSettled,
  Show,
} from "solid-js";

// Loaded on first open, with the editor code it builds on.
const LogPanel = lazy(() => import("@/features/toolbar/run/LogPanel"), {
  export: "LogPanel",
});

// Full strength when usable, faded and muted when not.
const BUTTON_CLASS =
  "shrink-0 rounded-full text-foreground hover:bg-foreground/10 dark:hover:bg-foreground/10 disabled:text-muted-foreground disabled:opacity-40";

// A shorter spin reads as a click that did nothing.
const MIN_SPIN_MS = 2000;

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

/** Stands in for an empty list. An error can hold long unbroken names. */
function Message(props: { text: string }) {
  return (
    <MenuItem disabled>
      <span class="min-w-0 [overflow-wrap:anywhere]">{props.text}</span>
    </MenuItem>
  );
}

/** Refresh on a menu's title row. */
function RefreshItem(props: {
  label: string;
  busy: boolean;
  onRefresh: () => void;
}) {
  const [held, setHeld] = createSignal(false);
  const spinning = () => held() || props.busy;
  let timer: number | undefined;
  onCleanup(() => clearTimeout(timer));
  const select = () => {
    // A focused button loses focus when disabled, and the menu loses its keys.
    document.activeElement
      ?.closest<HTMLElement>("[data-menu-panel]")
      ?.focus({ preventScroll: true });
    setHeld(true);
    timer = window.setTimeout(() => setHeld(false), MIN_SPIN_MS);
    props.onRefresh();
  };
  return (
    <MenuItem
      label={props.label}
      keepOpen
      disabled={spinning()}
      class="w-auto rounded-lg p-1.5 text-muted-foreground"
      onSelect={select}
    >
      <span class="sr-only">{props.label}</span>
      <Icon
        icon={Refresh01Icon}
        size={14}
        strokeWidth={1.75}
        class={spinning() ? "size-3.5 animate-spin" : "size-3.5"}
      />
    </MenuItem>
  );
}

export function RunControls(props: ToolbarContext) {
  const [picked, setPicked] = createSignal<{ path?: string; id: string }>();
  const [found, setFound] = createSignal<Detection | null>(null);
  const [logOpen, setLogOpen] = createSignal(false);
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
  const toggleLog = () => setLogOpen((open) => !open);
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

  return (
    <>
      <Show when={logOpen()}>
        <Loading>
          <LogPanel title="Run log" onClose={() => setLogOpen(false)} />
        </Loading>
      </Show>
      <Show when={project() || inProgress()}>
        <DockableBar label="Run controls">
          <Button
            variant="ghost"
            size="sm"
            class={`${BUTTON_CLASS} h-7 gap-1.5 px-2 text-xs aria-expanded:bg-foreground/10`}
            title={inProgress() ? "Show log" : "Run"}
            aria-expanded={
              inProgress() ? (logOpen() ? "true" : "false") : undefined
            }
            disabled={!inProgress() && (!project() || !selected())}
            onClick={() => (inProgress() ? toggleLog() : start())}
          >
            <Icon
              icon={PlayIcon}
              size={15}
              strokeWidth={1.75}
              fill="currentColor"
              class={busy() ? "size-[15px] terax-blink" : "size-[15px]"}
            />
            <span role="status">{runLabel()}</span>
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            class={BUTTON_CLASS}
            title="Stop"
            aria-label="Stop"
            disabled={!inProgress() || run()?.phase === "stopping"}
            onClick={() => void stopRun()}
          >
            <Icon
              icon={StopIcon}
              size={15}
              strokeWidth={1.75}
              fill="currentColor"
            />
          </Button>
          <Show when={reloadable()}>
            <Button
              variant="ghost"
              size="icon-sm"
              class={BUTTON_CLASS}
              title="Hot reload"
              aria-label="Hot reload"
              onClick={() => void reloadRun(false)}
            >
              <Icon icon={FlashIcon} size={15} strokeWidth={1.75} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              class={BUTTON_CLASS}
              title="Hot restart"
              aria-label="Hot restart"
              onClick={() => void reloadRun(true)}
            >
              <Icon icon={RotateClockwiseIcon} size={15} strokeWidth={1.75} />
            </Button>
          </Show>
          <DropdownMenu
            label="Run destination"
            side="bottom"
            align="end"
            class="[--menu-content-max-height:24rem] [--menu-content-min-width:16rem]"
            onOpen={() => {
              setPickedTab(undefined);
              refreshDevices();
            }}
            trigger={(trigger) => (
              <button
                type="button"
                title={selected()?.name ?? "Choose a device"}
                aria-label={`Run destination: ${selected()?.name ?? "none"}`}
                aria-haspopup="menu"
                aria-expanded={trigger.open() ? "true" : "false"}
                aria-controls={trigger.open() ? trigger.id : undefined}
                class="flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2 text-xs text-foreground outline-none hover:bg-foreground/10 focus-visible:bg-foreground/10 aria-expanded:bg-foreground/10"
                id={trigger.triggerId}
                onKeyDown={trigger.onKeyDown}
                onClick={trigger.toggle}
              >
                <Icon icon={SmartPhone01Icon} size={14} strokeWidth={1.75} />
                <span class="max-w-32 truncate max-[720px]:hidden">
                  {selected()?.name ?? (devices() ? "No devices" : "Devices")}
                </span>
                <Icon icon={ArrowDown01Icon} size={12} strokeWidth={2} />
              </button>
            )}
          >
            {() => (
              <>
                <div class="flex items-center justify-between pr-1">
                  <MenuLabel>Devices</MenuLabel>
                  <RefreshItem
                    label="Refresh devices"
                    busy={deviceList.busy()}
                    onRefresh={refreshDevices}
                  />
                </div>
                <Show when={platforms().length > 1}>
                  <PlatformTabs
                    platforms={platforms()}
                    active={tab()}
                    onSelect={setPickedTab}
                  />
                </Show>
                <For
                  each={groups()}
                  fallback={<Message text={listMessage()} />}
                >
                  {(group, index) => (
                    <>
                      <Show when={index() > 0}>
                        <MenuSeparator />
                      </Show>
                      {/* The title row already names the physical group. */}
                      <Show when={group.label !== "Devices"}>
                        <MenuLabel>{group.label}</MenuLabel>
                      </Show>
                      <For each={group.devices}>
                        {(device) => (
                          <MenuItem
                            kind="radio"
                            label={device.name}
                            checked={device.id === selected()?.id}
                            disabled={!!device.disabledReason}
                            onSelect={() => choose(device.id)}
                          >
                            <span class="flex flex-1 flex-col">
                              {device.name}
                              <Show when={device.disabledReason}>
                                <span class="text-[10px] text-muted-foreground">
                                  {device.disabledReason}
                                </span>
                              </Show>
                            </span>
                          </MenuItem>
                        )}
                      </For>
                    </>
                  )}
                </For>
              </>
            )}
          </DropdownMenu>
          <DropdownMenu
            label={target().one}
            side="bottom"
            align="end"
            class="[--menu-content-max-height:24rem] [--menu-content-min-width:14rem]"
            onOpen={refreshTargets}
            trigger={(trigger) => (
              <button
                type="button"
                title={
                  selectedTarget() ?? `Choose a ${target().one.toLowerCase()}`
                }
                aria-label={`${target().one}: ${selectedTarget() ?? "none"}`}
                aria-haspopup="menu"
                aria-expanded={trigger.open() ? "true" : "false"}
                aria-controls={trigger.open() ? trigger.id : undefined}
                class="flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2 text-xs text-foreground outline-none hover:bg-foreground/10 focus-visible:bg-foreground/10 aria-expanded:bg-foreground/10"
                id={trigger.triggerId}
                onKeyDown={trigger.onKeyDown}
                onClick={trigger.toggle}
              >
                <Icon icon={Layers01Icon} size={14} strokeWidth={1.75} />
                <span class="max-w-32 truncate max-[720px]:hidden">
                  {selectedTarget() ?? target().one}
                </span>
                <Icon icon={ArrowDown01Icon} size={12} strokeWidth={2} />
              </button>
            )}
          >
            {() => (
              <>
                <div class="flex items-center justify-between pr-1">
                  <MenuLabel>{target().many}</MenuLabel>
                  <RefreshItem
                    label={`Refresh ${target().many.toLowerCase()}`}
                    busy={targetList.busy()}
                    onRefresh={refreshTargets}
                  />
                </div>
                <For
                  each={targets()}
                  fallback={<Message text={targetMessage()} />}
                >
                  {(name) => (
                    <MenuItem
                      kind="radio"
                      label={name}
                      checked={name === selectedTarget()}
                      onSelect={() => chooseTarget(name)}
                    >
                      <span class="flex-1">{name}</span>
                    </MenuItem>
                  )}
                </For>
              </>
            )}
          </DropdownMenu>
        </DockableBar>
      </Show>
    </>
  );
}
