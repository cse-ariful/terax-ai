import { commands, type WorkspaceEnv } from "@/core/commands";
import { CommandsSection } from "@/features/toolbar/commands/CommandsSection";
import { resolveFolder } from "@/features/toolbar/commands/folder";
import {
  displayName,
  type ProjectCommand,
  parseCommands,
  saveCommand,
} from "@/features/toolbar/commands/model";
import {
  commandLog,
  forgetCommand,
  statuses,
} from "@/features/toolbar/commands/session";
import { commandsOutlet } from "@/features/toolbar/outlets";
import type { ToolbarContext } from "@/features/toolbar/registry";
import {
  logTarget,
  RUN_LOG,
  setLogTarget,
} from "@/features/toolbar/run/logTarget";
import { Portal } from "@solidjs/web";
import { createEffect, createSignal, Loading, lazy, Show } from "solid-js";

const LogPanel = lazy(() => import("@/features/toolbar/run/LogPanel"), {
  export: "LogPanel",
});

const storageKey = (root: string) => `terax.toolbar.commands:${root}`;

function load(root: string): ProjectCommand[] {
  try {
    return parseCommands(localStorage.getItem(storageKey(root)));
  } catch {
    return [];
  }
}

/** A monorepo keeps its servers beside the app, so the repository is the project. */
async function projectRoot(folder: string, workspace: WorkspaceEnv | null) {
  const repo = await commands
    .gitResolveRepo(folder, workspace)
    .catch(() => null);
  return repo?.repoRoot ?? folder;
}

/** Keeps the project's saved commands and shows them in the right panel. */
export function CommandControls(props: ToolbarContext) {
  const [root, setRoot] = createSignal<string>();
  const [saved, setSaved] = createSignal<ProjectCommand[]>([]);

  createEffect(
    () => ({
      folder: props.folder,
      workspace: props.workspace,
      // Nothing is looked up while the panel is closed.
      shown: !!commandsOutlet(),
    }),
    ({ folder, workspace, shown }) => {
      if (!shown) return;
      let current = true;
      // The native runner starts commands on this computer only.
      if (!folder || workspace?.kind === "wsl") setRoot(undefined);
      else {
        void projectRoot(folder, workspace ?? null).then((next) => {
          if (current) setRoot(next);
        });
      }
      return () => {
        current = false;
      };
    },
  );
  createEffect(root, (path) => {
    setSaved(path ? load(path) : []);
  });

  // Read again before writing, as another window may have changed the list.
  const update = (change: (list: ProjectCommand[]) => ProjectCommand[]) => {
    const path = root();
    if (!path) return;
    const next = change(load(path));
    setSaved(next);
    try {
      localStorage.setItem(storageKey(path), JSON.stringify(next));
    } catch {
      /* storage may be unavailable */
    }
  };
  const remove = (id: string) => {
    if (logTarget() === id) setLogTarget(undefined);
    forgetCommand(id);
    update((list) => list.filter((command) => command.id !== id));
  };
  const folders = async (parent: string) => {
    const path = root();
    if (!path) return [];
    const entries = await commands.fsReadDir(
      await resolveFolder(path, parent),
      // Hidden ones are listed once their dot is typed.
      true,
      false,
      props.workspace ?? null,
    );
    return entries
      .filter((entry) => entry.kind === "dir")
      .map((entry) => entry.name);
  };

  const shownLog = () => {
    const target = logTarget();
    return target === RUN_LOG ? undefined : target;
  };
  const title = (id: string) => {
    const command =
      saved().find((entry) => entry.id === id) ?? statuses().get(id)?.command;
    return command ? displayName(command) : "Command log";
  };

  return (
    <>
      <Show when={shownLog()} keyed>
        {(id) => (
          <Loading>
            <LogPanel
              title={title(id)}
              log={commandLog(id)}
              onClose={() => setLogTarget(undefined)}
            />
          </Loading>
        )}
      </Show>
      <Show when={commandsOutlet()} keyed>
        {(outlet) => (
          <Portal mount={outlet}>
            <Show when={root() || statuses().size}>
              <CommandsSection
                root={root()}
                saved={saved()}
                folders={folders}
                onSave={(command) =>
                  update((list) => saveCommand(list, command))
                }
                onDelete={remove}
              />
            </Show>
          </Portal>
        )}
      </Show>
    </>
  );
}
