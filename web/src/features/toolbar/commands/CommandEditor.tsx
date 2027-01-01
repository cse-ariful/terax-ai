import { FolderInput } from "@/features/toolbar/commands/FolderInput";
import type { ProjectCommand } from "@/features/toolbar/commands/model";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { createSignal } from "solid-js";

const CAPTION = "text-xs text-muted-foreground";

/** Adds or changes a command. */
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
  // What was typed, once anything was. Until then the saved command decides.
  const [typed, setTyped] = createSignal<string>();
  const empty = () => !(typed() ?? props.command?.command ?? "").trim();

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
    <Dialog
      title={props.command ? "Edit command" : "Add command"}
      description="A server or script to run from a folder of this project."
      onDismiss={props.onCancel}
      initialFocus={() => command}
    >
      <form class="flex min-w-0 flex-col gap-3" onSubmit={save}>
        <div class="flex flex-col gap-1">
          <span class={CAPTION}>Command</span>
          <Input
            ref={command}
            value={props.command?.command ?? ""}
            placeholder="Such as pnpm dev"
            aria-label="Command"
            spellcheck={false}
            autocapitalize="off"
            autocorrect="off"
            class="font-mono"
            onInput={(event) => setTyped(event.currentTarget.value)}
          />
        </div>
        <div class="flex flex-col gap-1">
          <span class={CAPTION}>Name (optional)</span>
          <Input
            ref={name}
            value={props.command?.name ?? ""}
            placeholder="Such as API server"
            aria-label="Name"
            spellcheck={false}
          />
        </div>
        <div class="flex flex-col gap-1">
          <span class={CAPTION}>Folder</span>
          <FolderInput
            ref={(element) => {
              folder = element;
            }}
            value={props.command?.folder ?? ""}
            list={props.folders}
            inline
          />
        </div>
        <div class="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={props.onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={empty()}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
