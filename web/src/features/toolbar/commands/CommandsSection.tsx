import { CommandEditor } from "@/features/toolbar/commands/CommandEditor";
import { CommandRow } from "@/features/toolbar/commands/CommandRow";
import type {
  ProjectCommand,
  RunFolder,
} from "@/features/toolbar/commands/model";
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
  ComputerTerminal01Icon,
  PlusSignIcon,
} from "@hugeicons/core-free-icons";
import { createEffect, createSignal, For, Show } from "solid-js";

const folderName = (path: string) =>
  path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/** The project's commands, and any still running from another project. */
export function CommandsSection(props: {
  root?: string;
  /** False where the project's file cannot be written. */
  canAdd: boolean;
  saved: readonly ProjectCommand[];
  folders: (parent: string) => Promise<readonly string[]>;
  /** Where a command of the project at `root` runs, if not the current folder. */
  otherFolder: (
    command: ProjectCommand,
    root?: string,
  ) => RunFolder | undefined;
  onSave: (next: ProjectCommand, previous?: ProjectCommand) => void;
  onRun: (command: ProjectCommand) => void;
  onDelete: (command: ProjectCommand) => void;
}) {
  // The command being edited, as it was when its editor opened.
  const [editing, setEditing] = createSignal<{ command?: ProjectCommand }>();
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
  const listed = () => props.saved.length > 0 || elsewhere().length > 0;

  return (
    <section
      aria-label="Custom commands"
      data-filled={listed() ? "" : undefined}
      class={GROUP_CARD}
    >
      <div
        class={[
          GROUP_HEADER,
          "py-2 pl-3",
          listed()
            ? "rounded-t-[11px] border-b border-border"
            : "rounded-[11px]",
        ]}
      >
        <Icon
          icon={ComputerTerminal01Icon}
          size={16}
          strokeWidth={1.75}
          class="size-4 shrink-0 text-muted-foreground"
        />
        <h2 class="min-w-0 flex-1 truncate text-xs font-semibold">
          Custom commands
        </h2>
        <Show when={props.canAdd}>
          <button
            type="button"
            class={CIRCLE_BUTTON}
            title="Add command"
            aria-label="Add command"
            onClick={() => setEditing({})}
          >
            <Icon icon={PlusSignIcon} size={14} strokeWidth={2} />
          </button>
        </Show>
      </div>
      <Show when={listed()}>
        <ul class="flex flex-col gap-1 p-1.5">
          <For each={props.saved}>
            {(command) => (
              <CommandRow
                command={command}
                status={statuses().get(command.id)}
                folder={props.otherFolder(command, props.root)}
                onRun={() => props.onRun(command)}
                onStop={() => void stopCommand(command.id)}
                onOpenLog={() => setLogTarget(command.id)}
                onEdit={() => setEditing({ command })}
                onDelete={() => props.onDelete(command)}
              />
            )}
          </For>
          <For each={elsewhere()} keyed={(status) => status.command.id}>
            {(status) => (
              <CommandRow
                command={status().command}
                status={status()}
                project={folderName(status().root)}
                folder={props.otherFolder(status().command, status().root)}
                onRun={() => void startCommand(status().command, status().root)}
                onStop={() => void stopCommand(status().command.id)}
                onOpenLog={() => setLogTarget(status().command.id)}
              />
            )}
          </For>
        </ul>
      </Show>
      <Show when={editing()} keyed>
        {(state) => (
          <CommandEditor
            command={state.command}
            folders={props.folders}
            onSave={(next) => {
              props.onSave(next, state.command);
              setEditing(undefined);
            }}
            onCancel={() => setEditing(undefined)}
          />
        )}
      </Show>
    </section>
  );
}
