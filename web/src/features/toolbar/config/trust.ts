import type { ProjectCommand } from "@/features/toolbar/commands/model";
import { parseFolders } from "@/features/toolbar/run/folders";

// What this computer's user has added or allowed. A repository's file cannot
// write here, so what it lists is not trusted just by being listed.
const storageKey = (root: string) => `terax.toolbar.trusted:${root}`;

export const appKey = (folder: string) => JSON.stringify(["app", folder]);

export const commandKey = (
  command: Pick<ProjectCommand, "command" | "folder">,
) => JSON.stringify(["run", command.command, command.folder]);

function list(root: string) {
  try {
    return parseFolders(localStorage.getItem(storageKey(root)));
  } catch {
    return [];
  }
}

export const isTrusted = (root: string, key: string) =>
  list(root).includes(key);

export function trust(root: string, key: string) {
  const kept = list(root);
  if (kept.includes(key)) return;
  try {
    localStorage.setItem(storageKey(root), JSON.stringify([...kept, key]));
  } catch {
    /* storage may be unavailable */
  }
}
