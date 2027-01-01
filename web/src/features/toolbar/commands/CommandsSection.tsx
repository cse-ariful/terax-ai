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
import { Button } from "@/ui/button";
import { Icon } from "@/ui/Icon";
import { Add01Icon, ComputerTerminal01Icon } from "@hugeicons/core-free-icons";
import { createEffect, createSignal, For, Show } from "solid-js";

const NEW = "new";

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
  const summary = () => {
    const total = props.saved.length;
    if (!total) return "Run servers and scripts from this project";
    const running = props.saved.filter((command) =>
      isActive(statuses().get(command.id)),
    ).length;
    const text = total === 1 ? "1 command" : `${total} commands`;
    return running ? `${text} · ${running} running` : text;
  };
  const save = (command: ProjectCommand) => {
    props.onSave(command);
    setEditing(undefined);
  };
  const editor = (command?: ProjectCommand) => (
    <CommandEditor
      command={command}
      folders={props.folders}
      onSave={save}
      onCancel={() => setEditing(undefined)}
    />
  );

  return (
    <section aria-label="Commands" class="flex flex-col gap-1 p-2">
      <div class="flex items-center gap-2.5 px-2">
        <Icon
          icon={ComputerTerminal01Icon}
          size={16}
          strokeWidth={1.75}
          class="size-4 shrink-0 text-muted-foreground"
        />
        <div class="min-w-0 flex-1">
          <h2 class="truncate text-xs font-semibold">Commands</h2>
          <p class="truncate text-[11px] text-muted-foreground">{summary()}</p>
        </div>
        <Show when={props.root}>
          <Button
            variant="ghost"
            size="icon-xs"
            title="Add command"
            aria-label="Add command"
            onClick={() => setEditing(NEW)}
          >
            <Icon icon={Add01Icon} size={14} strokeWidth={1.75} />
          </Button>
        </Show>
      </div>
      <ul class="flex flex-col">
        <For each={props.saved}>
          {(command) => (
            <Show when={editing() !== command.id} fallback={editor(command)}>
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
            </Show>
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
        <Show when={editing() === NEW}>{editor()}</Show>
      </ul>
    </section>
  );
}
