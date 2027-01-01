import { commands, type WorkspaceEnv } from "@/core/commands";

/** Holds a project's app folders and commands, at its root. */
export const CONFIG_FILE = ".terax.yaml";
export const configPath = (root: string) =>
  `${root.replace(/\/+$/, "")}/${CONFIG_FILE}`;

/** Where they were kept before the file, which stands in until it exists. */
export const commandsKey = (root: string) => `terax.toolbar.commands:${root}`;
export const foldersKey = (root: string) => `terax.toolbar.projects:${root}`;

function hasSaved(path: string) {
  try {
    return [commandsKey(path), foldersKey(path)].some((key) => {
      const stored = localStorage.getItem(key);
      return !!stored && stored !== "[]";
    });
  } catch {
    return false;
  }
}

/** The folder and those above it, nearest first. */
export function ancestors(folder: string): string[] {
  const parts = folder.replace(/\/+$/, "").split("/");
  return parts
    .map((_, index) => parts.slice(0, parts.length - index).join("/"))
    .filter(Boolean);
}

const pending = new Map<string, Promise<string>>();

const hasFile = (path: string, workspace: WorkspaceEnv | null) =>
  commands.fsStat(configPath(path), workspace, null).then(
    () => true,
    () => false,
  );

async function find(folder: string, workspace: WorkspaceEnv | null) {
  const repo = await commands
    .gitResolveRepo(folder, workspace)
    .catch(() => null);
  const top = repo?.repoRoot;
  const above = ancestors(folder);
  const within = top ? above.slice(0, above.indexOf(top) + 1) : above;
  // The nearest folder with a file of its own is the project.
  for (const path of within.length || !top ? within : [top])
    if (await hasFile(path, workspace)) return path;
  // Else a monorepo keeps its servers beside the apps, so the repository is the
  // project. Without one, it is the nearest folder something was saved on.
  return top ?? above.find(hasSaved) ?? folder;
}

/** The project a folder belongs to. Callers asking at once share one lookup. */
export function projectRoot(folder: string, workspace: WorkspaceEnv | null) {
  const key = `${workspace?.kind ?? ""}\n${folder}`;
  let root = pending.get(key);
  if (!root) {
    root = find(folder, workspace).finally(() => pending.delete(key));
    pending.set(key, root);
  }
  return root;
}
