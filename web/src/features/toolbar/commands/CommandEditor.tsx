import { FolderInput } from "@/features/toolbar/commands/FolderInput";
import type { ProjectCommand } from "@/features/toolbar/commands/model";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { onSettled } from "solid-js";

const FIELD = "h-7 rounded-md px-2 text-xs!";

/** Adds or changes a command, in place in the list. */
export function CommandEditor(props: {
  command?: ProjectCommand;
  /** Folder names inside `parent`, offered while typing the folder. */
  folders: (parent: string) => Promise<readonly string[]>;
  onSave: (command: ProjectCommand) => void;
  onCancel: () => void;
}) {
  let name!: HTMLInputElement;
  let command!: HTMLInputElement;
  let folder!: HTMLInputElement;
  onSettled(() => {
    queueMicrotask(() => command.isConnected && command.focus());
  });

  const save = (event: SubmitEvent) => {
    event.preventDefault();
    if (!command.value.trim()) return command.focus();
    props.onSave({
      id: props.command?.id ?? crypto.randomUUID(),
      name: name.value.trim(),
      command: command.value.trim(),
      // Completion ends a folder with a slash.
      folder: folder.value.trim().replace(/(?<=[^/])\/+$/, ""),
    });
  };

  return (
    <li>
      <form
        class="flex flex-col gap-1.5 rounded-lg border border-border p-2"
        onSubmit={save}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.defaultPrevented) return;
          event.preventDefault();
          props.onCancel();
        }}
      >
        <Input
          ref={name}
          value={props.command?.name ?? ""}
          placeholder="Name (optional)"
          aria-label="Name"
          spellcheck={false}
          class={FIELD}
        />
        <Input
          ref={command}
          value={props.command?.command ?? ""}
          placeholder="Command, such as pnpm dev"
          aria-label="Command"
          spellcheck={false}
          autocapitalize="off"
          autocorrect="off"
          class={`${FIELD} font-mono`}
        />
        <FolderInput
          ref={(element) => {
            folder = element;
          }}
          value={props.command?.folder ?? ""}
          list={props.folders}
          class={FIELD}
        />
        <div class="flex justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => props.onCancel()}
          >
            Cancel
          </Button>
          <Button type="submit" size="xs">
            Save
          </Button>
        </div>
      </form>
    </li>
  );
}
