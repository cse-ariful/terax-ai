import { createElapsed } from "@/features/toolbar/run/elapsed";
import type { Run, RunStatus } from "@/features/toolbar/run/session";
import { Icon } from "@/ui/Icon";
import {
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  LeftToRightListBulletIcon,
  Loading03Icon,
  StopCircleIcon,
} from "@hugeicons/core-free-icons";
import { Show } from "solid-js";

const PHASE_TEXT: Record<RunStatus["phase"], string> = {
  building: "Building…",
  launching: "Launching…",
  running: "Running",
  stopping: "Stopping…",
  stopped: "Stopped",
  finished: "Finished",
  failed: "Failed",
};

const PHASE_ICON = {
  building: { icon: Loading03Icon, class: "animate-spin" },
  launching: { icon: Loading03Icon, class: "animate-spin" },
  stopping: { icon: Loading03Icon, class: "animate-spin" },
  running: { icon: CheckmarkCircle02Icon, class: "text-emerald-500" },
  finished: { icon: CheckmarkCircle02Icon, class: "text-emerald-500" },
  stopped: { icon: StopCircleIcon, class: "text-amber-500" },
  failed: { icon: CancelCircleIcon, class: "text-destructive" },
};

const count = (n: number, one: string) => `· ${n} ${one}${n === 1 ? "" : "s"}`;

/** Phase, duration, diagnostics and progress of a run. Shows and hides its log. */
export function RunStatusLine(props: {
  status: RunStatus;
  summary: Run["summary"];
  logOpen: boolean;
  onToggleLog: () => void;
}) {
  const live = () => props.status.endedAt === undefined;
  const elapsed = createElapsed(
    () => props.status.startedAt,
    () => props.status.endedAt,
  );
  const icon = () => PHASE_ICON[props.status.phase];

  return (
    <button
      type="button"
      title={props.logOpen ? "Hide the log" : "Show the log"}
      aria-pressed={props.logOpen ? "true" : "false"}
      class="flex w-full min-w-0 flex-col gap-0.5 rounded-lg px-2 py-1.5 text-left text-[11px] outline-none hover:bg-foreground/5 focus-visible:bg-foreground/10 aria-pressed:bg-muted"
      onClick={() => props.onToggleLog()}
    >
      <span class="flex w-full flex-wrap items-center gap-x-1.5">
        <Icon
          icon={icon().icon}
          size={12}
          strokeWidth={2}
          class={`size-3 shrink-0 ${icon().class}`}
        />
        <span class="font-medium">{PHASE_TEXT[props.status.phase]}</span>
        <span class="text-muted-foreground tabular-nums">{elapsed()}</span>
        <Show when={props.summary.errors}>
          {(errors) => (
            <span class="text-destructive">{count(errors(), "error")}</span>
          )}
        </Show>
        <Show when={props.summary.warnings}>
          {(warnings) => (
            <span class="text-amber-600 dark:text-amber-400">
              {count(warnings(), "warning")}
            </span>
          )}
        </Show>
        {/* Says that the row can be pressed. */}
        <Icon
          icon={LeftToRightListBulletIcon}
          size={12}
          strokeWidth={2}
          class="ml-auto size-3 shrink-0 text-muted-foreground"
        />
      </span>
      <Show when={live() && props.summary.detail}>
        {(detail) => (
          <span class="w-full truncate font-mono text-muted-foreground">
            {detail()}
          </span>
        )}
      </Show>
    </button>
  );
}
