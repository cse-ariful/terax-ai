import { commands, type IosDevice, type IosRunPhase } from "@/core/commands";
import {
  detectIosProject,
  type IosProject,
} from "@/features/toolbar/ios/detect";
import { groupDevices, pickDevice } from "@/features/toolbar/ios/model";
import { projectFiles } from "@/features/toolbar/ios/projectFiles";
import type { ToolbarContext } from "@/features/toolbar/registry";
import { Button } from "@/ui/button";
import { Icon } from "@/ui/Icon";
import { MenuItem, MenuLabel, MenuSeparator } from "@/ui/menu-items";
import { DropdownMenu } from "@/ui/menu-popup";
import { Spinner } from "@/ui/spinner";
import { toast } from "@/ui/toast";
import {
  ArrowDown01Icon,
  PlayIcon,
  SmartPhone01Icon,
  StopIcon,
} from "@hugeicons/core-free-icons";
import { Channel } from "@tauri-apps/api/core";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  onSettled,
  Show,
} from "solid-js";

const BUTTON_CLASS =
  "shrink-0 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground";

const storageKey = (project: string) => `terax.toolbar.ios.device:${project}`;

type RunStatus = {
  phase: IosRunPhase | "launched" | "failed";
  project: string;
  error?: string;
};

const PHASE_LABEL: Record<RunStatus["phase"], string> = {
  building: "Building",
  launching: "Launching",
  launched: "Launched",
  failed: "Failed",
};

export function IosRunControls(props: ToolbarContext) {
  const [devices, setDevices] = createSignal<IosDevice[]>();
  const [failure, setFailure] = createSignal<string>();
  const [picked, setPicked] = createSignal<{ path?: string; udid: string }>();
  const [project, setProject] = createSignal<IosProject | null>(null);
  const [run, setRun] = createSignal<RunStatus>();
  const [focused, setFocused] = createSignal(0);
  const busy = () => {
    const phase = run()?.phase;
    return phase === "building" || phase === "launching";
  };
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

  let loading = false;
  let active = true;
  onCleanup(() => {
    active = false;
  });
  async function refresh() {
    if (loading) return;
    loading = true;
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
    }
  }
  createEffect(projectPath, (path) => {
    if (path) void refresh();
  });

  // A finished result belongs to its project; a build in progress stays visible.
  const status = () => {
    const current = run();
    return current && (busy() || current.project === projectPath())
      ? current
      : undefined;
  };

  let starting = false;
  async function start() {
    const target = project();
    const device = selected();
    if (!target || !device || starting) return;
    starting = true;
    const report = (phase: RunStatus["phase"], error?: string) => {
      if (active) setRun({ phase, project: target.path, error });
    };
    report("building");
    const phases = new Channel<IosRunPhase>();
    phases.onmessage = (phase) => {
      if (starting) report(phase);
    };
    try {
      await commands.iosRun(
        target.path,
        target.project,
        device.udid,
        device.kind === "simulator",
        phases,
      );
      starting = false;
      report("launched");
    } catch (error) {
      starting = false;
      report("failed", String(error));
      toast("Run failed", { description: String(error) });
    }
  }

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
    <Show when={project() || busy()}>
      <div class="flex shrink-0 items-center gap-0.5">
        <span
          role="status"
          title={status()?.error}
          class={[
            "flex shrink-0 items-center gap-1.5 text-xs",
            status() && "px-1.5",
            status()?.phase === "failed"
              ? "text-destructive"
              : "text-muted-foreground",
          ]}
        >
          <Show when={busy()}>
            <Spinner class="size-3.5" aria-hidden="true" />
          </Show>
          <Show when={status()}>
            {(current) => PHASE_LABEL[current().phase]}
          </Show>
        </span>
        <DropdownMenu
          label="Run destination"
          side="bottom"
          align="end"
          class="[--menu-content-min-width:16rem]"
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
            <For
              each={groups()}
              fallback={<MenuItem disabled>{listMessage()}</MenuItem>}
            >
              {(group, index) => (
                <>
                  <Show when={index() > 0}>
                    <MenuSeparator />
                  </Show>
                  <MenuLabel>{group.label}</MenuLabel>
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
          )}
        </DropdownMenu>
        <Button
          variant="ghost"
          size="icon-sm"
          class={BUTTON_CLASS}
          title="Run"
          aria-label="Run"
          disabled={!project() || !selected() || busy()}
          onClick={() => void start()}
        >
          <Icon icon={PlayIcon} size={15} strokeWidth={1.75} />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          class={BUTTON_CLASS}
          title="Stop is not available yet"
          aria-label="Stop"
          disabled
        >
          <Icon icon={StopIcon} size={15} strokeWidth={1.75} />
        </Button>
      </div>
    </Show>
  );
}
