import {
  docked,
  dockOutlet,
  setBarDocked,
  toggleDocked,
} from "@/features/toolbar/dock";
import { FloatingBar } from "@/features/toolbar/FloatingBar";
import { Icon } from "@/ui/Icon";
import { PinIcon, PinOffIcon } from "@hugeicons/core-free-icons";
import { Portal } from "@solidjs/web";
import { type Element, onSettled, Show } from "solid-js";

function PinButton() {
  return (
    <button
      type="button"
      aria-label="Pin to toolbar"
      aria-pressed={docked() ? "true" : "false"}
      title={docked() ? "Unpin from toolbar" : "Pin to toolbar"}
      class="flex size-7 shrink-0 items-center justify-center rounded-full text-foreground outline-none hover:bg-foreground/10 focus-visible:bg-foreground/10"
      onClick={toggleDocked}
    >
      <Icon
        icon={docked() ? PinOffIcon : PinIcon}
        size={14}
        strokeWidth={1.75}
      />
    </button>
  );
}

function DockedBar(props: { label: string; children: Element }) {
  onSettled(() => {
    setBarDocked(true);
    return () => setBarDocked(false);
  });
  return (
    <section
      aria-label={props.label}
      class="flex shrink-0 items-center gap-0.5"
    >
      {props.children}
      <PinButton />
    </section>
  );
}

/** Floats until pinned to the toolbar, and floats while that is hidden. */
export function DockableBar(props: { label: string; children: Element }) {
  return (
    <Show
      when={docked() && dockOutlet()}
      keyed
      fallback={
        <FloatingBar label={props.label}>
          {props.children}
          <Show when={dockOutlet()}>
            <PinButton />
          </Show>
        </FloatingBar>
      }
    >
      {(outlet) => (
        <Portal mount={outlet}>
          <DockedBar label={props.label}>{props.children}</DockedBar>
        </Portal>
      )}
    </Show>
  );
}
