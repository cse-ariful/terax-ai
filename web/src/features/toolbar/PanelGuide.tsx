import { IS_MAC } from "@/core/platform";
import { Icon } from "@/ui/Icon";
import {
  ComputerTerminal01Icon,
  SmartPhone01Icon,
} from "@hugeicons/core-free-icons";
import { For, Show } from "solid-js";

const NOTES = [
  // The native runners build on macOS only.
  ...(IS_MAC
    ? [
        {
          icon: SmartPhone01Icon,
          title: "Mobile apps",
          text: "iOS, Android and Flutter projects are detected automatically, with actions to run them and view their logs. For an app in a subfolder, use + in the title bar.",
        },
      ]
    : []),
  {
    icon: ComputerTerminal01Icon,
    title: "Custom commands",
    text: "Use + on Custom commands to save a server or script for the project root or a nested folder, then start it with its run button. They are kept in .terax.yaml.",
  },
];

/** Says what the panel does, while it has nothing to run. */
export function PanelGuide(props: { wsl: boolean }) {
  return (
    // Held back briefly, so it does not flash while a project is detected.
    <div class="flex min-h-0 flex-1 animate-in flex-col overflow-y-auto p-4 delay-200 duration-200 fill-mode-backwards fade-in-0 peer-has-[[data-filled]]:hidden">
      {/* The native runners start nothing inside WSL. */}
      <Show
        when={!props.wsl}
        fallback={
          <p class="m-auto text-center text-xs text-muted-foreground">
            Run actions are not available in WSL workspaces.
          </p>
        }
      >
        <ul class="m-auto flex max-w-72 flex-col gap-4">
          <For each={NOTES}>
            {(note) => (
              <li class="flex gap-2.5">
                <Icon
                  icon={note.icon}
                  size={16}
                  strokeWidth={1.75}
                  class="mt-px size-4 shrink-0 text-muted-foreground"
                />
                <div class="min-w-0">
                  <h3 class="text-xs font-medium">{note.title}</h3>
                  <p class="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                    {note.text}
                  </p>
                </div>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </div>
  );
}
