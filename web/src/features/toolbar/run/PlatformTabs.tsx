import type { RunPlatform } from "@/core/commands";
import { PLATFORM_LABEL } from "@/features/toolbar/run/model";
import { MenuItem } from "@/ui/menu-items";
import { For } from "solid-js";

/** Switches the listed devices. Menu items, so arrow keys reach them. */
export function PlatformTabs(props: {
  platforms: readonly RunPlatform[];
  active?: RunPlatform;
  onSelect: (platform: RunPlatform) => void;
}) {
  const step = (event: KeyboardEvent) => {
    const by =
      event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!by) return;
    event.preventDefault();
    event.stopPropagation();
    const tabs = Array.from(
      (event.currentTarget as HTMLElement).querySelectorAll("button"),
    );
    const at = tabs.indexOf(event.target as HTMLButtonElement);
    const next = tabs[(at + by + tabs.length) % tabs.length];
    next?.focus();
    next?.click();
  };
  return (
    <fieldset
      aria-label="Platform"
      class="mx-1 mb-1 flex gap-0.5 rounded-xl bg-foreground/[0.06] p-0.5"
      onKeyDown={step}
    >
      <For each={props.platforms}>
        {(platform) => (
          <MenuItem
            kind="radio"
            label={PLATFORM_LABEL[platform]}
            checked={platform === props.active}
            keepOpen
            // The highlight marks the tab, so the radio tick is hidden.
            class="w-auto flex-1 justify-center rounded-[10px] px-2.5 py-1 pr-2.5 text-xs text-muted-foreground aria-checked:bg-background aria-checked:text-foreground aria-checked:shadow-sm [&>span[aria-hidden]]:hidden"
            onSelect={() => props.onSelect(platform)}
          >
            {PLATFORM_LABEL[platform]}
          </MenuItem>
        )}
      </For>
    </fieldset>
  );
}
