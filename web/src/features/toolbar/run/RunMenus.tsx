import type { RunController } from "@/features/toolbar/run/controller";
import { PLATFORM_LABEL } from "@/features/toolbar/run/model";
import { PlatformTabs } from "@/features/toolbar/run/PlatformTabs";
import { Icon } from "@/ui/Icon";
import { MenuItem, MenuLabel, MenuSeparator } from "@/ui/menu-items";
import { DropdownMenu } from "@/ui/menu-popup";
import {
  ArrowDown01Icon,
  Layers01Icon,
  Refresh01Icon,
  SmartPhone01Icon,
} from "@hugeicons/core-free-icons";
import { createSignal, For, onCleanup, Show } from "solid-js";

const TRIGGER_CLASS =
  "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-xs text-foreground outline-none hover:bg-foreground/10 focus-visible:bg-foreground/10 aria-expanded:bg-foreground/10";

// A shorter spin reads as a click that did nothing.
const MIN_SPIN_MS = 2000;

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

export function DeviceMenu(props: { controller: RunController }) {
  const {
    platforms,
    devices,
    selected,
    tab,
    setPickedTab,
    groups,
    listMessage,
    choose,
    refreshDevices,
  } = props.controller;
  const detail = () => {
    const device = selected();
    if (!device) return "Run destination";
    const kind = device.isVirtual
      ? `${device.group.replace(/^Simulators, /, "")} · ${device.booted ? "Booted" : "Shutdown"}`
      : "Device";
    const where = device.platform
      ? `${PLATFORM_LABEL[device.platform]} · ${kind}`
      : kind;
    const name = props.controller.project()?.name;
    return name ? `${name} → ${where}` : where;
  };
  const dot = () => {
    const device = selected();
    if (device && !device.isVirtual) return "bg-sky-500";
    return device?.booted ? "bg-emerald-500" : "bg-muted-foreground/60";
  };
  return (
    <DropdownMenu
      label="Run destination"
      side="bottom"
      align="start"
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
          class={TRIGGER_CLASS}
          id={trigger.triggerId}
          onKeyDown={trigger.onKeyDown}
          onClick={trigger.toggle}
        >
          <span class="relative shrink-0">
            <Icon
              icon={SmartPhone01Icon}
              size={18}
              strokeWidth={1.75}
              class="size-[18px] text-muted-foreground"
            />
            <span
              aria-hidden="true"
              class={`absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-card ${dot()}`}
            />
          </span>
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate font-medium">
              {selected()?.name ?? (devices() ? "No devices" : "Devices")}
            </span>
            <span class="truncate text-[11px] text-muted-foreground">
              {detail()}
            </span>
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
              busy={props.controller.devicesBusy()}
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
          <For each={groups()} fallback={<Message text={listMessage()} />}>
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
  );
}

export function TargetMenu(props: { controller: RunController }) {
  const {
    target,
    targets,
    selectedTarget,
    chooseTarget,
    targetMessage,
    refreshTargets,
  } = props.controller;
  return (
    <DropdownMenu
      label={target().one}
      side="bottom"
      align="start"
      class="[--menu-content-max-height:24rem] [--menu-content-min-width:14rem]"
      onOpen={refreshTargets}
      trigger={(trigger) => (
        <button
          type="button"
          title={selectedTarget() ?? `Choose a ${target().one.toLowerCase()}`}
          aria-label={`${target().one}: ${selectedTarget() ?? "none"}`}
          aria-haspopup="menu"
          aria-expanded={trigger.open() ? "true" : "false"}
          aria-controls={trigger.open() ? trigger.id : undefined}
          class="flex h-7 max-w-[50%] shrink-0 items-center gap-1.5 rounded-full bg-foreground/[0.06] px-2.5 text-xs text-foreground outline-none hover:bg-foreground/10 focus-visible:bg-foreground/10 aria-expanded:bg-foreground/10"
          id={trigger.triggerId}
          onKeyDown={trigger.onKeyDown}
          onClick={trigger.toggle}
        >
          <Icon
            icon={Layers01Icon}
            size={13}
            strokeWidth={1.75}
            class="size-[13px] shrink-0 text-muted-foreground"
          />
          <span class="truncate">{selectedTarget() ?? target().one}</span>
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
              busy={props.controller.targetsBusy()}
              onRefresh={refreshTargets}
            />
          </div>
          <For each={targets()} fallback={<Message text={targetMessage()} />}>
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
  );
}
