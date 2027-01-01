import { CommandsSection } from "@/features/toolbar/commands/CommandsSection";
import { listFolders } from "@/features/toolbar/commands/folder";
import {
  commandFolder,
  displayName,
  needsHome,
  otherFolder,
  type ProjectCommand,
} from "@/features/toolbar/commands/model";
import {
  commandLog,
  forgetCommand,
  startCommand,
  statuses,
} from "@/features/toolbar/commands/session";
import type { ConfigChange } from "@/features/toolbar/config/file";
import {
  createProjectConfig,
  reportConfigError,
  updateConfig,
} from "@/features/toolbar/config/store";
import { commandKey, isTrusted, trust } from "@/features/toolbar/config/trust";
import { commandsOutlet } from "@/features/toolbar/outlets";
import { projectRoot } from "@/features/toolbar/projectRoot";
import type { ToolbarContext } from "@/features/toolbar/registry";
import {
  logTarget,
  runOfTarget,
  setLogTarget,
} from "@/features/toolbar/run/logTarget";
import { Button } from "@/ui/button";
import { AlertDialog } from "@/ui/dialog";
import { Portal } from "@solidjs/web";
import { homeDir } from "@tauri-apps/api/path";
import { createEffect, createSignal, Loading, lazy, Show } from "solid-js";

const LogPanel = lazy(() => import("@/features/toolbar/run/LogPanel"), {
  export: "LogPanel",
});

/** Shows the project's commands in the right panel, and runs them. */
export function CommandControls(props: ToolbarContext) {
  const [root, setRoot] = createSignal<string>();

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
  const config = createProjectConfig(root, () => props.workspace);
  const current = () => {
    const loaded = config();
    return loaded && loaded.root === root() ? loaded : undefined;
  };
  const saved = () => current()?.commands ?? [];
  const [home, setHome] = createSignal<string>();
  // Asked for only where a command's folder starts at it.
  createEffect(
    () => saved().some((command) => needsHome(command.folder)),
    (needed) => {
      if (needed) void homeDir().then(setHome);
    },
  );
  /** A command from the project's file, waiting for a first yes. */
  const [asking, setAsking] = createSignal<{
    command: ProjectCommand;
    root: string;
  }>();

  const update = (change: ConfigChange) => {
    const path = root();
    if (!path) return;
    void updateConfig(path, props.workspace ?? null, change).catch(
      reportConfigError,
    );
  };
  const run = (command: ProjectCommand) => {
    const path = root();
    if (!path) return;
    // A repository's file can hold anything, so what it names is shown first.
    if (current()?.saved && !isTrusted(path, commandKey(command)))
      setAsking({ command, root: path });
    else void startCommand(command, path);
  };
  const remove = (command: ProjectCommand) => {
    if (logTarget() === command.id) setLogTarget(undefined);
    forgetCommand(command.id);
    update({ kind: "removeCommand", previous: command });
  };
  const folders = async (parent: string) => {
    const path = root();
    if (!path) return [];
    return listFolders(path, parent, props.workspace ?? null);
  };

  const elsewhere = (command: ProjectCommand, base?: string) =>
    base
      ? otherFolder(base, command.folder, props.folder ?? undefined, home())
      : undefined;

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
      <Show when={asking()} keyed>
        {({ command, root }) => (
          <AlertDialog
            title={`Run ${displayName(command)}?`}
            description="It comes from .terax.yaml and has not been run on this computer."
            onDismiss={() => setAsking(undefined)}
          >
            <code class="block max-h-32 overflow-auto rounded-lg bg-foreground/5 p-2 font-mono text-xs break-all whitespace-pre-wrap">
              {command.command}
            </code>
            <p class="text-xs break-all text-muted-foreground">
              In {commandFolder(root, command.folder)}
            </p>
            <div class="flex justify-end gap-2">
              <Button
                data-dialog-initial-focus
                variant="ghost"
                onClick={() => setAsking(undefined)}
              >
                Cancel
              </Button>
              <Button
                onClick={() => {
                  setAsking(undefined);
                  trust(root, commandKey(command));
                  void startCommand(command, root);
                }}
              >
                Run
              </Button>
            </div>
          </AlertDialog>
        )}
      </Show>
      <Show when={commandsOutlet()} keyed>
        {(outlet) => (
          <Portal mount={outlet}>
            <Show when={root() || statuses().size}>
              <CommandsSection
                root={root()}
                canAdd={!!root() && !current()?.error}
                saved={saved()}
                folders={folders}
                otherFolder={elsewhere}
                onSave={(next, previous) => {
                  const { id: _, ...entry } = next;
                  update({ kind: "saveCommand", previous, next: entry });
                }}
                onRun={run}
                onDelete={remove}
              />
            </Show>
          </Portal>
        )}
      </Show>
    </>
  );
}
