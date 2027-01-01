import { CommandEditor } from "@/features/toolbar/commands/CommandEditor";
import { CommandRow } from "@/features/toolbar/commands/CommandRow";
import type { ProjectCommand } from "@/features/toolbar/commands/model";
import {
  isActive,
  startCommand,
  statuses,
  stopCommand,
} from "@/features/toolbar/commands/session";
import { setLogTarget } from "@/features/toolbar/run/logTarget";
import { CIRCLE_BUTTON } from "@/ui/circle-button";
import { GROUP_CARD, GROUP_HEADER } from "@/ui/group-card";
import { Icon } from "@/ui/Icon";
import {
  ArrowDown01Icon,
  ArrowRight01Icon,
  ComputerTerminal01Icon,
  PlusSignIcon,
} from "@hugeicons/core-free-icons";
import {
  createEffect,
  createSignal,
  createUniqueId,
  For,
  Show,
} from "solid-js";

const NEW = "new";
const COLLAPSED_KEY = "terax.toolbar.commandsCollapsed";

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

const folderName = (path: string) =>
  path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/** The project's commands, and any still running from another project. */
export function CommandsSection(props: {
  root?: string;
  saved: readonly ProjectCommand[];
  folders: (parent: string) => Promise<readonly string[]>;
  onSave: (command: ProjectCommand) => void;
  onDelete: (id: string) => void;
}) {
  const [editing, setEditing] = createSignal<string>();
  const [collapsed, setCollapsed] = createSignal(readCollapsed());
  const listId = createUniqueId();
  const collapse = (next: boolean) => {
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
    } catch {
      /* storage may be unavailable */
    }
  };
  // An open editor would save into the project moved to.
  createEffect(
    () => props.root,
    () => {
      setEditing(undefined);
    },
  );
  const elsewhere = () =>
    Array.from(statuses().values()).filter(
      (status) =>
        isActive(status) &&
        !props.saved.some((command) => command.id === status.command.id),
    );
  /** Whether any row is on screen. */
  const listed = () =>
    !collapsed() && (props.saved.length > 0 || elsewhere().length > 0);
  /** Says what is running too, which a collapsed list would hide. */
  const summary = () => {
    const total = props.saved.length;
    const running =
      elsewhere().length +
      props.saved.filter((command) => isActive(statuses().get(command.id)))
        .length;
    if (!total && !running) return "Run servers and scripts from this project";
    const text = total === 1 ? "1 command" : `${total} commands`;
    return running ? `${text} · ${running} running` : text;
  };
  const save = (command: ProjectCommand) => {
    props.onSave(command);
    setEditing(undefined);
    // A new command is shown, not saved out of sight.
    collapse(false);
  };

  return (
    <section aria-label="Commands" class={GROUP_CARD}>
      <div
        class={[
          GROUP_HEADER,
          "py-1 pl-1",
          listed()
            ? "rounded-t-[11px] border-b border-border"
            : "rounded-[11px]",
        ]}
      >
        <h2 class="min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={collapsed() ? "false" : "true"}
            aria-controls={listed() ? listId : undefined}
            class="flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2 py-1 text-left outline-none hover:bg-foreground/5 focus-visible:bg-foreground/10"
            onClick={() => collapse(!collapsed())}
          >
            <Icon
              icon={ComputerTerminal01Icon}
              size={16}
              strokeWidth={1.75}
              class="size-4 shrink-0 text-muted-foreground"
            />
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="truncate text-xs font-semibold">Commands</span>
              <span class="truncate text-[11px] font-normal text-muted-foreground">
                {summary()}
              </span>
            </span>
            <Icon
              icon={collapsed() ? ArrowRight01Icon : ArrowDown01Icon}
              size={12}
              strokeWidth={2}
              class="size-3 shrink-0 text-muted-foreground"
            />
          </button>
        </h2>
        <Show when={props.root}>
          <button
            type="button"
            class={CIRCLE_BUTTON}
            title="Add command"
            aria-label="Add command"
            onClick={() => setEditing(NEW)}
          >
            <Icon icon={PlusSignIcon} size={14} strokeWidth={2} />
          </button>
        </Show>
      </div>
      <Show when={listed()}>
        <ul id={listId} class="flex flex-col gap-1 p-1.5">
          <For each={props.saved}>
            {(command) => (
              <CommandRow
                command={command}
                status={statuses().get(command.id)}
                onRun={() => {
                  if (props.root) void startCommand(command, props.root);
                }}
                onStop={() => void stopCommand(command.id)}
                onOpenLog={() => setLogTarget(command.id)}
                onEdit={() => setEditing(command.id)}
                onDelete={() => props.onDelete(command.id)}
              />
            )}
          </For>
          <For each={elsewhere()} keyed={(status) => status.command.id}>
            {(status) => (
              <CommandRow
                command={status().command}
                status={status()}
                project={folderName(status().root)}
                onRun={() => void startCommand(status().command, status().root)}
                onStop={() => void stopCommand(status().command.id)}
                onOpenLog={() => setLogTarget(status().command.id)}
              />
            )}
          </For>
        </ul>
      </Show>
      <Show when={editing()} keyed>
        {(id) => (
          <CommandEditor
            command={props.saved.find((command) => command.id === id)}
            folders={props.folders}
            onSave={save}
            onCancel={() => setEditing(undefined)}
          />
        )}
      </Show>
    </section>
  );
}
