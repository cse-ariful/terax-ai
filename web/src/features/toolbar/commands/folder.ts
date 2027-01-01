import { commands, type WorkspaceEnv } from "@/core/commands";
import {
  commandFolder,
  expandHome,
  needsHome,
} from "@/features/toolbar/commands/model";
import { homeDir } from "@tauri-apps/api/path";

/** The full path of a folder as typed for a command of the project at `root`. */
export async function resolveFolder(root: string, folder: string) {
  const path = commandFolder(root, folder);
  return needsHome(path) ? expandHome(path, await homeDir()) : path;
}

/** Folder names inside `parent`, which is relative to the project's root. */
export async function listFolders(
  root: string,
  parent: string,
  workspace: WorkspaceEnv | null,
) {
  const entries = await commands.fsReadDir(
    await resolveFolder(root, parent),
    // Hidden ones are listed once their dot is typed.
    true,
    false,
    workspace,
  );
  return entries
    .filter((entry) => entry.kind === "dir")
    .map((entry) => entry.name);
}
