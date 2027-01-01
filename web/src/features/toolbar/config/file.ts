import type { ProjectCommand } from "@/features/toolbar/commands/model";
import {
  type Document,
  isMap,
  isScalar,
  isSeq,
  type Node,
  parseDocument,
  type YAMLMap,
  type YAMLSeq,
} from "yaml";

/** A command as the file holds it. */
export type CommandEntry = Omit<ProjectCommand, "id">;

export type ProjectConfig = { apps: string[]; commands: CommandEntry[] };

export type ConfigChange =
  | { kind: "addApp"; folder: string }
  | { kind: "removeApp"; folder: string }
  | { kind: "saveCommand"; previous?: ProjectCommand; next: CommandEntry }
  | { kind: "removeCommand"; previous: ProjectCommand };

const HEADER =
  " Run configurations for Terax: app folders and custom commands.";

function open(source: string): Document {
  const document = parseDocument(source);
  const [error] = document.errors;
  if (error) throw new Error(error.message.split("\n")[0]);
  if (document.contents !== null && !isMap(document.contents))
    throw new Error("It should hold apps and commands");
  for (const key of ["apps", "commands"]) {
    const node = document.get(key);
    if (node !== undefined && node !== null && !isSeq(node))
      throw new Error(`${key} should be a list`);
  }
  return document;
}

const text = (value: unknown) =>
  typeof value === "string" || typeof value === "number"
    ? String(value).trim()
    : "";

const readApp = (node: unknown) => (isScalar(node) ? text(node.value) : "");

function readCommand(node: unknown): CommandEntry | undefined {
  if (!isMap(node)) return undefined;
  const command = text(node.get("command"));
  if (!command) return undefined;
  return {
    name: text(node.get("name")),
    command,
    folder: text(node.get("folder")),
  };
}

const same = (a: CommandEntry | undefined, b: CommandEntry) =>
  a?.name === b.name && a.command === b.command && a.folder === b.folder;

export function parseConfig(source: string): ProjectConfig {
  const document = open(source);
  const items = (key: string): unknown[] => {
    const node = document.get(key);
    return isSeq(node) ? node.items : [];
  };
  return {
    apps: items("apps").map(readApp).filter(Boolean),
    commands: items("commands").flatMap((node) => readCommand(node) ?? []),
  };
}

function list(document: Document, key: string): YAMLSeq {
  let node = document.get(key);
  if (!isSeq(node)) {
    node = document.createNode([]);
    document.set(key, node);
  }
  const seq = node as YAMLSeq;
  seq.flow = false;
  return seq;
}

function drop(
  document: Document,
  key: string,
  matches: (node: unknown) => boolean,
) {
  const node = document.get(key);
  if (!isSeq(node)) return;
  const at = node.items.findIndex(matches);
  if (at >= 0) node.items.splice(at, 1);
  // An emptied list would be left behind as a stray [].
  if (!node.items.length) document.delete(key);
}

function apply(document: Document, change: ConfigChange) {
  switch (change.kind) {
    case "addApp": {
      const apps = list(document, "apps");
      if (!apps.items.some((node) => readApp(node) === change.folder))
        apps.add(document.createNode(change.folder));
      return;
    }
    case "removeApp":
      drop(document, "apps", (node) => readApp(node) === change.folder);
      return;
    case "saveCommand": {
      const commands = list(document, "commands");
      const { previous, next } = change;
      const found = previous
        ? commands.items.find((node) => same(readCommand(node), previous))
        : undefined;
      // Editing in place keeps comments and keys this version does not know.
      const node = (found ?? document.createNode({})) as YAMLMap<Node | string>;
      for (const key of ["name", "command", "folder"] as const) {
        if (next[key]) node.set(key, next[key]);
        else node.delete(key);
      }
      if (!found) commands.add(node);
      return;
    }
    case "removeCommand":
      drop(document, "commands", (node) =>
        same(readCommand(node), change.previous),
      );
  }
}

/** The file with the changes made, starting one where `source` is null. */
export function changeConfig(
  source: string | null,
  changes: readonly ConfigChange[],
): string {
  const document = open(source ?? "");
  if (!isMap(document.contents)) document.contents = document.createNode({});
  // An emptied file reads back as {}, which would keep later entries inline.
  (document.contents as YAMLMap).flow = false;
  if (source === null) document.commentBefore = HEADER;
  for (const change of changes) apply(document, change);
  // Folding would split a long command over several lines.
  return document.toString({ lineWidth: 0 });
}
