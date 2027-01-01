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
