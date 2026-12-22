import { commands, type IosDevice } from "@/core/commands";
import {
  detectIosProject,
  type IosProject,
} from "@/features/toolbar/ios/detect";
import { groupDevices, pickDevice } from "@/features/toolbar/ios/model";
import { projectFiles } from "@/features/toolbar/ios/projectFiles";
import {
  run,
  type RunStatus,
  startRun,
  stopRun,
} from "@/features/toolbar/ios/session";
import type { ToolbarContext } from "@/features/toolbar/registry";
import { Button } from "@/ui/button";
import { Icon } from "@/ui/Icon";
import { MenuItem, MenuLabel, MenuSeparator } from "@/ui/menu-items";
import { DropdownMenu } from "@/ui/menu-popup";
import { Spinner } from "@/ui/spinner";
import {
  ArrowDown01Icon,
  PlayIcon,
  Refresh01Icon,
  SmartPhone01Icon,
  StopIcon,
} from "@hugeicons/core-free-icons";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  lazy,
  Loading,
  onCleanup,
  onSettled,
  Show,
} from "solid-js";

// Loaded on first open, with the editor code it builds on.
const LogPanel = lazy(() => import("@/features/toolbar/ios/LogPanel"), {
  export: "LogPanel",
});

const BUTTON_CLASS =
  "shrink-0 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground";

// A shorter spin reads as a click that did nothing.
const MIN_SPIN_MS = 2000;

const storageKey = (project: string) => `terax.toolbar.ios.device:${project}`;

const PHASE_LABEL: Record<RunStatus["phase"], string> = {
  building: "Building",
  launching: "Launching",
  running: "Running",
  stopping: "Stopping",
  stopped: "Stopped",
  finished: "Finished",
  failed: "Failed",
};

export function IosRunControls(props: ToolbarContext) {
  const [devices, setDevices] = createSignal<IosDevice[]>();
  const [failure, setFailure] = createSignal<string>();
  const [picked, setPicked] = createSignal<{ path?: string; udid: string }>();
  const [project, setProject] = createSignal<IosProject | null>(null);
  const [logOpen, setLogOpen] = createSignal(false);
  const [focused, setFocused] = createSignal(0);
  const busy = () => {
    const phase = run()?.phase;
    return (
      phase === "building" || phase === "launching" || phase === "stopping"
    );
  };
  const inProgress = () => busy() || run()?.phase === "running";
  const groups = createMemo(() => groupDevices(devices() ?? []));
  const projectPath = createMemo(() => project()?.path);

  const remembered = () => {
    const path = projectPath();
    const choice = picked();
    if (choice && (!path || choice.path === path)) return choice.udid;
    return path
      ? (localStorage.getItem(storageKey(path)) ?? undefined)
      : undefined;
  };
  const selected = () => pickDevice(devices() ?? [], remembered());
  const choose = (udid: string) => {
    const path = projectPath();
    setPicked({ path, udid });
    if (path) localStorage.setItem(storageKey(path), udid);
  };
  const listMessage = () =>
    failure() ?? (devices() ? "No devices" : "Loading devices...");

  const [refreshing, setRefreshing] = createSignal(false);
  const [held, setHeld] = createSignal(false);
  const spinning = () => held() || refreshing();
  let holdTimer: number | undefined;
  onCleanup(() => clearTimeout(holdTimer));
  let loading = false;
  let active = true;
  onCleanup(() => {
    active = false;
  });
  async function refresh() {
    if (loading) return;
    loading = true;
    setRefreshing(true);
    try {
      const next = await commands.iosDevices();
      if (!active) return;
      // An unchanged list keeps the open menu's items and focus.
      if (JSON.stringify(next) !== JSON.stringify(devices())) setDevices(next);
      setFailure(undefined);
    } catch (error) {
      if (active) setFailure(String(error));
    } finally {
      loading = false;
      if (active) setRefreshing(false);
    }
  }
  createEffect(projectPath, (path) => {
    if (path) void refresh();
  });

  // A finished result belongs to its project; a run in progress stays visible.
  const status = () => {
    const current = run();
    return current && (inProgress() || current.project === projectPath())
      ? current
      : undefined;
  };

  const refreshClicked = () => {
    // A focused button loses focus when disabled, and the menu loses its keys.
    document.activeElement
      ?.closest<HTMLElement>("[data-menu-panel]")
      ?.focus({ preventScroll: true });
    setHeld(true);
    holdTimer = window.setTimeout(() => setHeld(false), MIN_SPIN_MS);
    void refresh();
  };

  const start = () => {
    const target = project();
    const device = selected();
    if (target && device) void startRun(target, device);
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
      const apply = (found: IosProject | null) => {
        if (current) setProject(found);
      };
      if (!folder || workspace?.kind === "wsl") apply(null);
      else {
        detectIosProject(folder, projectFiles(workspace)).then(apply, () =>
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
        <div class="flex shrink-0 items-center gap-0.5">
          <span role="status" class="flex shrink-0">
            <Show when={status()}>
              {(current) => (
                <button
                  type="button"
                  title={current().error ?? "Show logs"}
                  aria-expanded={logOpen() ? "true" : "false"}
                  class={[
                    "flex h-7 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-xs outline-none hover:bg-accent focus-visible:bg-accent aria-expanded:bg-accent",
                    current().phase === "failed"
                      ? "text-destructive"
                      : "text-muted-foreground",
                  ]}
                  onClick={() => setLogOpen((open) => !open)}
                >
                  <Show when={busy()}>
                    <Spinner class="size-3.5" aria-hidden="true" />
                  </Show>
                  {PHASE_LABEL[current().phase]}
                </button>
              )}
            </Show>
          </span>
          <DropdownMenu
            label="Run destination"
            side="bottom"
            align="end"
            class="[--menu-content-max-height:24rem] [--menu-content-min-width:16rem]"
            onOpen={() => void refresh()}
            trigger={(trigger) => (
              <button
                type="button"
                title={selected()?.name ?? "Choose a device"}
                aria-label={`Run destination: ${selected()?.name ?? "none"}`}
                aria-haspopup="menu"
                aria-expanded={trigger.open() ? "true" : "false"}
                aria-controls={trigger.open() ? trigger.id : undefined}
                class="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:bg-accent aria-expanded:bg-accent aria-expanded:text-foreground"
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
                  <MenuItem
                    label="Refresh devices"
                    keepOpen
                    disabled={spinning()}
                    class="w-auto rounded-lg p-1.5 text-muted-foreground"
                    onSelect={refreshClicked}
                  >
                    <span class="sr-only">Refresh devices</span>
                    <Icon
                      icon={Refresh01Icon}
                      size={14}
                      strokeWidth={1.75}
                      class={spinning() ? "size-3.5 animate-spin" : "size-3.5"}
                    />
                  </MenuItem>
                </div>
                <For
                  each={groups()}
                  fallback={<MenuItem disabled>{listMessage()}</MenuItem>}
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
                            checked={device.udid === selected()?.udid}
                            disabled={!!device.disabledReason}
                            onSelect={() => choose(device.udid)}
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
          <Button
            variant="ghost"
            size="icon-sm"
            class={BUTTON_CLASS}
            title="Run"
            aria-label="Run"
            disabled={!project() || !selected() || busy()}
            onClick={start}
          >
            <Icon icon={PlayIcon} size={15} strokeWidth={1.75} />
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
            <Icon icon={StopIcon} size={15} strokeWidth={1.75} />
          </Button>
        </div>
      </Show>
    </>
  );
}
