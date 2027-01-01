import { CommandsSection } from "@/features/toolbar/commands/CommandsSection";
import { listFolders } from "@/features/toolbar/commands/folder";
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
import { commandsKey, projectRoot } from "@/features/toolbar/projectRoot";
import type { ToolbarContext } from "@/features/toolbar/registry";
import {
  logTarget,
  runOfTarget,
  setLogTarget,
} from "@/features/toolbar/run/logTarget";
import { Portal } from "@solidjs/web";
import { createEffect, createSignal, Loading, lazy, Show } from "solid-js";

const LogPanel = lazy(() => import("@/features/toolbar/run/LogPanel"), {
  export: "LogPanel",
});

function load(root: string): ProjectCommand[] {
  try {
    return parseCommands(localStorage.getItem(commandsKey(root)));
  } catch {
    return [];
  }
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
      localStorage.setItem(commandsKey(path), JSON.stringify(next));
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
    return listFolders(path, parent, props.workspace ?? null);
  };

  const shownLog = () => {
    const target = logTarget();
    return runOfTarget(target) === undefined ? target : undefined;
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
