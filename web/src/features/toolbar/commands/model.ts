/** A terminal command saved on a project. */
export type ProjectCommand = {
  id: string;
  name: string;
  command: string;
  /** Where it runs: empty for the project's root, relative to it, or absolute. */
  folder: string;
};

export const displayName = (command: ProjectCommand) =>
  command.name.trim() || command.command;

/** Reads the saved list, dropping anything that is not a command. */
export function parseCommands(stored: string | null): ProjectCommand[] {
  let list: unknown;
  try {
    list = JSON.parse(stored ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  return list.flatMap((entry: Partial<ProjectCommand> | null) => {
    const { id, name, command, folder } = entry ?? {};
    if (typeof id !== "string" || typeof command !== "string") return [];
    return [
      {
        id,
        command,
        name: typeof name === "string" ? name : "",
        folder: typeof folder === "string" ? folder : "",
      },
    ];
  });
}

/** Adds the command, or replaces the one with its id. */
export function saveCommand(
  list: readonly ProjectCommand[],
  next: ProjectCommand,
): ProjectCommand[] {
  return list.some((command) => command.id === next.id)
    ? list.map((command) => (command.id === next.id ? next : command))
    : [...list, next];
}

const HOME = /^~(?=$|[\\/])/;
const ABSOLUTE = /^([A-Za-z]:|[\\/]|~(?=$|[\\/]))/;

export function commandFolder(root: string, folder: string): string {
  const path = folder.trim();
  if (!path) return root;
  if (ABSOLUTE.test(path)) return path;
  return `${root.replace(/[\\/]+$/, "")}/${path}`;
}

/** `~` stands for the home folder, as it does in a shell. */
export const expandHome = (path: string, home: string) =>
  path.replace(HOME, home.replace(/[\\/]+$/, ""));

export const needsHome = (path: string) => HOME.test(path);

// Colour and cursor codes would show as junk in the log.
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, "g");

export const stripAnsi = (text: string) => text.replace(ANSI, "");

/** Splits a typed folder into the part already chosen and the name being typed. */
export function splitFolder(input: string) {
  const at = Math.max(input.lastIndexOf("/"), input.lastIndexOf("\\"));
  return { parent: input.slice(0, at + 1), partial: input.slice(at + 1) };
}

// Left out of the list until their name is typed.
const QUIET = /^(\.|(node_modules|build|dist|target|Pods)$)/;

/** Names beginning with what was typed come before names only containing it. */
export function matchFolders(
  names: readonly string[],
  partial: string,
): string[] {
  const needle = partial.toLowerCase();
  // The parent folder is offered once a dot asks for it.
  const all = partial.startsWith(".") ? ["..", ...names] : names;
  const at = (name: string) => name.toLowerCase().indexOf(needle);
  return [
    ...all.filter((name) => at(name) === 0 && (needle || !QUIET.test(name))),
    ...all.filter((name) => at(name) > 0 && !QUIET.test(name)),
  ];
}
