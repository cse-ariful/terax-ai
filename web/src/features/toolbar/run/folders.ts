/** Resolves `.` and `..`, so one folder is always written one way. */
export function normalizePath(path: string): string {
  const kept: string[] = [];
  for (const part of path.split("/")) {
    if (part === "..") kept.pop();
    else if (part && part !== ".") kept.push(part);
  }
  return `/${kept.join("/")}`;
}

/** `path` as seen from `root`, which reads the same on every computer. */
export function relativeFolder(root: string, path: string): string {
  const from = normalizePath(root).split("/").filter(Boolean);
  const to = normalizePath(path).split("/").filter(Boolean);
  let shared = 0;
  while (shared < from.length && from[shared] === to[shared]) shared++;
  const up = from.slice(shared).map(() => "..");
  return [...up, ...to.slice(shared)].join("/") || ".";
}

/** The last two parts of a path, for a narrow place. */
export function shortPath(path: string): string {
  const parts = path.split("/").filter(Boolean);
  return parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : path;
}

/** The app folders saved on a project, as typed. */
export function parseFolders(stored: string | null): string[] {
  try {
    const list: unknown = JSON.parse(stored ?? "[]");
    return Array.isArray(list)
      ? list.filter((entry): entry is string => typeof entry === "string")
      : [];
  } catch {
    return [];
  }
}

export const folderName = (path: string) =>
  (path.split("/").filter(Boolean).pop() ?? "").replace(
    /\.(xcworkspace|xcodeproj)$/,
    "",
  );
