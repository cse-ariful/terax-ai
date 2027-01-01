/** Resolves `.` and `..`, so one folder is always written one way. */
export function normalizePath(path: string): string {
  const kept: string[] = [];
  for (const part of path.split("/")) {
    if (part === "..") kept.pop();
    else if (part && part !== ".") kept.push(part);
  }
  return `/${kept.join("/")}`;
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
