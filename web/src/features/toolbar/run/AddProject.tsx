import type { WorkspaceEnv } from "@/core/commands";
import { FolderInput } from "@/features/toolbar/commands/FolderInput";
import { listFolders } from "@/features/toolbar/commands/folder";
import type { Projects } from "@/features/toolbar/run/projects";
import type { Detection } from "@/features/toolbar/run/runners";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Icon } from "@/ui/Icon";
import { CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { createEffect, createSignal, Show } from "solid-js";

const KIND = { ios: "iOS", android: "Android", flutter: "Flutter" };
/** Typing this long a pause looks into the folder. */
const DETECT_DELAY = 150;

/** Adds a subfolder's app to the project, so it runs from anywhere in it. */
export function AddProject(props: {
  projects: Projects;
  workspace?: WorkspaceEnv;
}) {
  let folder!: HTMLInputElement;
  const { projects } = props;
  const [typed, setTyped] = createSignal("");
  /** What was found in the folder last looked into. */
  const [checked, setChecked] = createSignal<{
    typed: string;
    app: Detection | null;
  }>();
  const [error, setError] = createSignal<string>();
  const [busy, setBusy] = createSignal(false);
  const dismiss = () => projects.setAdding(false);

  createEffect(typed, (path) => {
    setError(undefined);
    if (!path.trim()) return;
    let current = true;
    const apply = (app: Detection | null) => {
      if (current) setChecked({ typed: path, app });
    };
    const timer = window.setTimeout(() => {
      projects.inspect(path).then(apply, () => apply(null));
    }, DETECT_DELAY);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  });

  /** Nothing while the folder on screen is still being looked into. */
  const result = () => {
    const last = checked();
    return last && last.typed === typed() ? last : undefined;
  };
  const found = () => result()?.app;
  const message = () => {
    if (!typed().trim()) return "Choose a folder";
    if (!result()) return "Looking for a project…";
    const app = found();
    return app
      ? `${KIND[app.runner.id]} project: ${app.project.name}`
      : "No iOS, Android or Flutter project in this folder";
  };

  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy() || !found()) return;
    setBusy(true);
    const failed = await projects.add(folder.value);
    setBusy(false);
    setError(failed);
  };

  return (
    <Dialog
      title="Add project folder"
      description="Pick the folder of an iOS, Android or Flutter app."
      onDismiss={dismiss}
      initialFocus={() => folder}
    >
      <form class="flex min-w-0 flex-col gap-3" onSubmit={save}>
        <FolderInput
          ref={(element) => {
            folder = element;
          }}
          value=""
          placeholder="Folder, such as ios or apps/mobile"
          inline
          onChange={setTyped}
          list={async (parent) => {
            const root = projects.root();
            return root
              ? listFolders(root, parent, props.workspace ?? null)
              : [];
          }}
        />
        <p
          role="status"
          class={[
            "flex min-w-0 items-center gap-1.5 text-xs",
            error()
              ? "text-destructive"
              : found()
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-muted-foreground",
          ]}
        >
          <Show when={!error() && found()}>
            <Icon
              icon={CheckmarkCircle02Icon}
              size={14}
              strokeWidth={2}
              class="size-3.5 shrink-0"
            />
          </Show>
          <span class="truncate">{error() ?? message()}</span>
        </p>
        <div class="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={dismiss}>
            Cancel
          </Button>
          <Button type="submit" disabled={!found() || busy()}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
