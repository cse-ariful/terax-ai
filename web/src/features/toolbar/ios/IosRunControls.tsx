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
import {
  ArrowDown01Icon,
  Layers01Icon,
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

// Full strength when usable, faded and muted when not.
const BUTTON_CLASS =
  "shrink-0 rounded-md text-foreground hover:bg-accent disabled:text-muted-foreground disabled:opacity-40";

// A shorter spin reads as a click that did nothing.
const MIN_SPIN_MS = 2000;

const storageKey = (project: string) => `terax.toolbar.ios.device:${project}`;
const schemeKey = (project: string) => `terax.toolbar.ios.scheme:${project}`;

/** Phases of a run in progress. Otherwise the button reads "Run". */
const PHASE_LABEL: Partial<Record<RunStatus["phase"], string>> = {
  building: "Building",
  launching: "Launching",
  running: "Running",
  stopping: "Stopping",
};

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
  const runLabel = () => {
    const phase = run()?.phase;
    return (phase && PHASE_LABEL[phase]) || "Run";
  };
  const toggleLog = () => setLogOpen((open) => !open);
  // A failure explains itself in the log, so show it.
  createEffect(
    () => run()?.phase,
    (phase) => {
      if (phase === "failed") setLogOpen(true);
    },
    { defer: true },
  );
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

  const [listed, setListed] = createSignal<{
    path: string;
    names?: string[];
    error?: string;
  }>();
  const [pickedScheme, setPickedScheme] = createSignal<{
    path: string;
    name: string;
  }>();
  const listedHere = () => {
    const current = listed();
    return current && current.path === projectPath() ? current : undefined;
  };
  const schemes = () => listedHere()?.names ?? [];
  const selectedScheme = () => {
    const path = projectPath();
    if (!path) return undefined;
    const choice = pickedScheme();
    const kept =
      choice?.path === path
        ? choice.name
        : (localStorage.getItem(schemeKey(path)) ?? undefined);
    const names = schemes();
    // Until the list arrives, the remembered scheme stands.
    return kept && (!names.length || names.includes(kept)) ? kept : names[0];
  };
  const chooseScheme = (name: string) => {
    const path = projectPath();
    if (!path) return;
    setPickedScheme({ path, name });
    localStorage.setItem(schemeKey(path), name);
  };
  const schemeMessage = () =>
    listedHere()?.error ?? (listedHere() ? "No schemes" : "Loading schemes...");

  const [refreshing, setRefreshing] = createSignal(false);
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
  const listing = new Set<string>();
  const [listingCount, setListingCount] = createSignal(0);
  async function loadSchemes() {
    const target = project();
    if (!target || listing.has(target.path)) return;
    const { path } = target;
    listing.add(path);
    setListingCount(listing.size);
    try {
      const names = await commands.iosSchemes(path, target.project);
      // The folder may have changed while xcodebuild was reading it.
      if (!active || projectPath() !== path) return;
      if (JSON.stringify(names) !== JSON.stringify(listedHere()?.names))
        setListed({ path, names });
    } catch (error) {
      if (active && projectPath() === path && !listedHere()?.names)
        setListed({ path, error: String(error) });
    } finally {
      listing.delete(path);
      if (active) setListingCount(listing.size);
    }
  }
  createEffect(projectPath, (path) => {
    if (!path) return;
    void refresh();
    void loadSchemes();
  });

  const start = () => {
    const target = project();
    const device = selected();
    if (target && device) void startRun(target, device, selectedScheme());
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
          <DropdownMenu
            label="Scheme"
            side="bottom"
            align="end"
            class="[--menu-content-max-height:24rem] [--menu-content-min-width:14rem]"
            onOpen={() => void loadSchemes()}
            trigger={(trigger) => (
              <button
                type="button"
                title={selectedScheme() ?? "Choose a scheme"}
                aria-label={`Scheme: ${selectedScheme() ?? "none"}`}
                aria-haspopup="menu"
                aria-expanded={trigger.open() ? "true" : "false"}
                aria-controls={trigger.open() ? trigger.id : undefined}
                class="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:bg-accent aria-expanded:bg-accent aria-expanded:text-foreground"
                id={trigger.triggerId}
                onKeyDown={trigger.onKeyDown}
                onClick={trigger.toggle}
              >
                <Icon icon={Layers01Icon} size={14} strokeWidth={1.75} />
                <span class="max-w-32 truncate max-[720px]:hidden">
                  {selectedScheme() ?? "Scheme"}
                </span>
                <Icon icon={ArrowDown01Icon} size={12} strokeWidth={2} />
              </button>
            )}
          >
            {() => (
              <>
                <div class="flex items-center justify-between pr-1">
                  <MenuLabel>Schemes</MenuLabel>
                  <RefreshItem
                    label="Refresh schemes"
                    busy={listingCount() > 0}
                    onRefresh={() => void loadSchemes()}
                  />
                </div>
                <For
                  each={schemes()}
                  fallback={<MenuItem disabled>{schemeMessage()}</MenuItem>}
                >
                  {(name) => (
                    <MenuItem
                      kind="radio"
                      label={name}
                      checked={name === selectedScheme()}
                      onSelect={() => chooseScheme(name)}
                    >
                      <span class="flex-1">{name}</span>
                    </MenuItem>
                  )}
                </For>
              </>
            )}
          </DropdownMenu>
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
                  <RefreshItem
                    label="Refresh devices"
                    busy={refreshing()}
                    onRefresh={() => void refresh()}
                  />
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
            size="sm"
            class={`${BUTTON_CLASS} h-7 gap-1.5 px-2 text-xs aria-expanded:bg-accent`}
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
        </div>
      </Show>
    </>
  );
}
