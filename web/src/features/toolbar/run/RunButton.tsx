import type { RunController } from "@/features/toolbar/run/controller";
import { run } from "@/features/toolbar/run/session";
import { phaseTone } from "@/features/toolbar/run/tone";
import { Button } from "@/ui/button";
import { Icon } from "@/ui/Icon";
import { PlayIcon, StopIcon } from "@hugeicons/core-free-icons";
import { Show } from "solid-js";

/** Run or Stop in the header, for while the panel is closed. */
export function RunButton(props: { controller: RunController }) {
  const { status, inProgress, runLabel, canStart, toggleRun } =
    props.controller;
  const label = () => (inProgress() ? "Stop" : "Run");
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      class="relative shrink-0 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
      title={inProgress() ? `Stop (${runLabel()})` : "Run"}
      aria-label={label()}
      disabled={inProgress() ? run()?.phase === "stopping" : !canStart()}
      onClick={toggleRun}
    >
      <Icon
        icon={inProgress() ? StopIcon : PlayIcon}
        size={15}
        strokeWidth={1.75}
        fill="currentColor"
        class="size-[15px]"
      />
      <Show when={phaseTone(status()?.phase)}>
        {(tone) => (
          <span
            aria-hidden="true"
            class={`absolute top-1 right-1 size-1.5 rounded-full ${tone()}`}
          />
        )}
      </Show>
      <span role="status" class="sr-only">
        {inProgress() ? runLabel() : ""}
      </span>
    </Button>
  );
}
