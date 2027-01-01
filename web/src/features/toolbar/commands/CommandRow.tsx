import { writeClipboardText } from "@/core/textClipboard";
import { cn } from "@/core/utils";
import {
  displayName,
  type ProjectCommand,
  type RunFolder,
} from "@/features/toolbar/commands/model";
import {
  type CommandStatus,
  isActive,
} from "@/features/toolbar/commands/session";
import { createElapsed } from "@/features/toolbar/run/elapsed";
import { CIRCLE_BUTTON } from "@/ui/circle-button";
import { Icon } from "@/ui/Icon";
import { MenuItem, MenuSeparator } from "@/ui/menu-items";
import { DropdownMenu } from "@/ui/menu-popup";
import { toast } from "@/ui/toast";
import {
  Folder01Icon,
  MoreHorizontalIcon,
  PlayIcon,
  SourceCodeIcon,
  StopIcon,
} from "@hugeicons/core-free-icons";
import { Show } from "solid-js";

const DOT = {
  running: "bg-emerald-500",
  stopping: "bg-amber-500 terax-blink",
  finished: "bg-sky-500",
  failed: "bg-destructive",
  stopped: undefined,
};

const copy = (text: string) =>
  void writeClipboardText(text).then(
    () => toast("Command copied"),
    (error) => toast("Could not copy", { description: String(error) }),
  );

function Subtitle(props: { command: string; status?: CommandStatus }) {
  const elapsed = createElapsed(
    () => props.status?.startedAt ?? 0,
    // Nothing ticks for a command that has not run.
    () => (props.status ? props.status.endedAt : 0),
  );
  const text = () => {
    const status = props.status;
    if (!status) return props.command;
    if (status.phase === "running") return `Running · ${elapsed()}`;
    if (status.phase === "stopping") return "Stopping…";
    if (status.phase === "finished") return `Finished · ${elapsed()}`;
    if (status.phase === "stopped") return "Stopped";
    return status.message ?? "Failed";
  };
  const tone = () => {
    if (!props.status) return "font-mono text-muted-foreground";
    if (props.status.phase === "running")
      return "text-emerald-600 dark:text-emerald-400";
    return props.status.phase === "failed"
      ? "text-destructive"
      : "text-muted-foreground";
  };
  return <span class={`truncate text-[11px] ${tone()}`}>{text()}</span>;
}

/** One command: its status, and Run or Stop. The name opens its output. */
export function CommandRow(props: {
  command: ProjectCommand;
  status?: CommandStatus;
  /** Names the project of a command that is not this one's. */
  project?: string;
  /** Set where it runs outside the current folder. */
  folder?: RunFolder;
  onRun: () => void;
  onStop: () => void;
  onOpenLog: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const active = () => isActive(props.status);
  const name = () => displayName(props.command);
  const dot = () => props.status && DOT[props.status.phase];

  return (
    <li class="flex items-center gap-2 rounded-lg pr-1 hover:bg-foreground/5">
      <button
        type="button"
        class="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-xs outline-none focus-visible:bg-foreground/10"
        title={props.status ? "Show the output" : props.command.command}
        disabled={!props.status}
        onClick={() => props.onOpenLog()}
      >
        <span class="relative shrink-0">
          <Icon
            icon={SourceCodeIcon}
            size={16}
            strokeWidth={1.75}
            class="size-4 text-muted-foreground"
          />
          <Show when={dot()}>
            {(tone) => (
              <span
                aria-hidden="true"
                class={`absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-card ${tone()}`}
              />
            )}
          </Show>
        </span>
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="truncate font-medium">
            {props.project ? `${props.project} · ${name()}` : name()}
          </span>
          <Show when={props.folder}>
            {(folder) => (
              <span
                class="flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground"
                title={folder().path}
              >
                <Icon
                  icon={Folder01Icon}
                  size={11}
                  strokeWidth={1.75}
                  class="size-[11px] shrink-0"
                />
                <span class="truncate">{folder().label}</span>
              </span>
            )}
          </Show>
          <Subtitle command={props.command.command} status={props.status} />
        </span>
      </button>
      <button
        type="button"
        class={cn(
          CIRCLE_BUTTON,
          "disabled:opacity-50",
          active() &&
            "bg-destructive/15 text-destructive ring-destructive/20 hover:bg-destructive/25 hover:text-destructive",
        )}
        title={active() ? `Stop ${name()}` : `Run ${props.command.command}`}
        aria-label={`${active() ? "Stop" : "Run"} ${name()}`}
        disabled={props.status?.phase === "stopping"}
        onClick={() => (active() ? props.onStop() : props.onRun())}
      >
        <Icon
          icon={active() ? StopIcon : PlayIcon}
          size={14}
          strokeWidth={2}
          fill="currentColor"
        />
      </button>
      <Show when={props.onEdit}>
        <DropdownMenu
          label={`${name()} options`}
          side="bottom"
          align="end"
          trigger={(trigger) => (
            <button
              type="button"
              class={CIRCLE_BUTTON}
              title="More"
              aria-label={`More for ${name()}`}
              aria-haspopup="menu"
              aria-expanded={trigger.open() ? "true" : "false"}
              aria-controls={trigger.open() ? trigger.id : undefined}
              id={trigger.triggerId}
              onKeyDown={trigger.onKeyDown}
              onClick={trigger.toggle}
            >
              <Icon icon={MoreHorizontalIcon} size={14} strokeWidth={2} />
            </button>
          )}
        >
          {() => (
            <>
              <MenuItem onSelect={props.onEdit}>Edit…</MenuItem>
              <Show when={props.status?.phase === "running"}>
                <MenuItem onSelect={props.onRun}>Restart</MenuItem>
              </Show>
              <MenuItem onSelect={() => copy(props.command.command)}>
                Copy Command
              </MenuItem>
              <MenuSeparator />
              <MenuItem destructive onSelect={props.onDelete}>
                Delete
              </MenuItem>
            </>
          )}
        </DropdownMenu>
      </Show>
    </li>
  );
}
