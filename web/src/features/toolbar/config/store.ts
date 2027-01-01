import { commands, type WorkspaceEnv } from "@/core/commands";
import { watchPreviewFile } from "@/core/watchPreviewFile";
import {
  type ProjectCommand,
  parseCommands,
} from "@/features/toolbar/commands/model";
import type {
  CommandEntry,
  ConfigChange,
  ProjectConfig,
} from "@/features/toolbar/config/file";
import { appKey, commandKey, trust } from "@/features/toolbar/config/trust";
import {
  commandsKey,
  configPath,
  foldersKey,
} from "@/features/toolbar/projectRoot";
import { parseFolders } from "@/features/toolbar/run/folders";
import { toast } from "@/ui/toast";
import { createEffect, createSignal } from "solid-js";

export type LoadedConfig = {
  root: string;
  apps: readonly string[];
  commands: readonly ProjectCommand[];
  settings: ProjectConfig["settings"];
  /** False while there is no file and this computer's storage stands in. */
  saved: boolean;
  /** Set where the file cannot be understood, so it is left alone. */
  error?: string;
};

// The parser loads with the first file there is, which keeps it out of startup.
const format = () => import("@/features/toolbar/config/file");

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export const reportConfigError = (error: unknown) =>
  toast("Could not update .terax.yaml", { description: message(error) });

/** The file's text, or null where there is none. */
async function readText(path: string, workspace: WorkspaceEnv | null) {
  try {
    const file = await commands.fsReadFile(path, workspace, false);
    if (file.kind !== "text") throw new Error("It is not a readable text file");
    return file.content;
  } catch (error) {
    const there = await commands.fsStat(path, workspace, null).then(
      () => true,
      () => false,
    );
    if (there) throw error;
    return null;
  }
}

/** What earlier versions kept on this computer only. */
function stored(root: string) {
  try {
    return {
      apps: parseFolders(localStorage.getItem(foldersKey(root))),
      commands: parseCommands(localStorage.getItem(commandsKey(root))),
    };
  } catch {
    return { apps: [], commands: [] };
  }
}

// A command has no id in the file. One edited here keeps the id it had, so a
// run of it stays with it.
const aliases = new Map<string, string>();

const nameKey = (root: string, entry: CommandEntry) =>
  `${root}\n${entry.name || entry.command}`;

function identify(
  root: string,
  entries: readonly CommandEntry[],
): ProjectCommand[] {
  const used = new Set<string>();
  return entries.map((entry) => {
    const key = nameKey(root, entry);
    let id = aliases.get(key) ?? key;
    for (let n = 2; used.has(id); n++) id = `${key}\n${n}`;
    used.add(id);
    return { ...entry, id };
  });
}

async function read(
  root: string,
  workspace: WorkspaceEnv | null,
): Promise<LoadedConfig> {
  try {
    const text = await readText(configPath(root), workspace);
    if (text === null)
      return { root, ...stored(root), settings: {}, saved: false };
    const config = (await format()).parseConfig(text);
    return {
      root,
      apps: config.apps,
      commands: identify(root, config.commands),
      settings: config.settings,
      saved: true,
    };
  } catch (error) {
    return {
      root,
      apps: [],
      commands: [],
      settings: {},
      saved: true,
      error: message(error),
    };
  }
}

type Source = {
  listeners: Set<(config: LoadedConfig) => void>;
  last?: LoadedConfig;
  reload: () => Promise<void>;
  stop: () => void;
};

// One read and one watch per project, however many sections show it.
const sources = new Map<string, Source>();

const sourceKey = (root: string, workspace: WorkspaceEnv | null) =>
  `${workspace?.kind ?? ""}\n${root}`;

function open(root: string, workspace: WorkspaceEnv | null) {
  let latest = 0;
  const source: Source = {
    listeners: new Set(),
    stop: () => {},
    reload: async () => {
      const turn = ++latest;
      const next = await read(root, workspace);
      if (turn !== latest) return;
      if (JSON.stringify(next) === JSON.stringify(source.last)) return;
      source.last = next;
      for (const notify of source.listeners) notify(next);
    },
  };
  sources.set(sourceKey(root, workspace), source);
  const reload = () => void source.reload();
  source.stop = watchPreviewFile(configPath(root), workspace, reload, reload);
  return source;
}

function watchConfig(
  root: string,
  workspace: WorkspaceEnv | null,
  listener: (config: LoadedConfig) => void,
) {
  const key = sourceKey(root, workspace);
  const source = sources.get(key) ?? open(root, workspace);
  source.listeners.add(listener);
  if (source.last) listener(source.last);
  return () => {
    source.listeners.delete(listener);
    if (source.listeners.size) return;
    source.stop();
    sources.delete(key);
  };
}

/** The project's run configurations, following the file as it changes. */
export function createProjectConfig(
  root: () => string | undefined,
  workspace: () => WorkspaceEnv | undefined,
) {
  const [config, setConfig] = createSignal<LoadedConfig>();
  createEffect(
    () => ({ root: root(), workspace: workspace() ?? null }),
    ({ root, workspace }) => {
      setConfig(undefined);
      if (!root) return;
      return watchConfig(root, workspace, setConfig);
    },
  );
  return config;
}

async function write(
  root: string,
  workspace: WorkspaceEnv | null,
  change: ConfigChange,
) {
  const path = configPath(root);
  // Read again before writing, as the file may have been edited since.
  const text = await readText(path, workspace);
  // The first write moves what this computer had kept into the file.
  const moved = text === null ? stored(root) : undefined;
  const changes: ConfigChange[] = [
    ...(moved?.apps ?? []).map((folder) => ({
      kind: "addApp" as const,
      folder,
    })),
    ...(moved?.commands ?? []).map(({ id: _, ...next }) => ({
      kind: "saveCommand" as const,
      next,
    })),
    change,
  ];
  const next = (await format()).changeConfig(text, changes);
  for (const folder of moved?.apps ?? []) trust(root, appKey(folder));
  for (const command of moved?.commands ?? []) {
    trust(root, commandKey(command));
    aliases.set(nameKey(root, command), command.id);
  }
  if (change.kind === "saveCommand") {
    trust(root, commandKey(change.next));
    if (change.previous)
      aliases.set(nameKey(root, change.next), change.previous.id);
  }
  await commands.fsWriteFile(path, next, workspace, null);
  if (moved) {
    try {
      localStorage.removeItem(foldersKey(root));
      localStorage.removeItem(commandsKey(root));
    } catch {
      /* storage may be unavailable */
    }
  }
  await sources.get(sourceKey(root, workspace))?.reload();
}

// One write at a time, so that none starts from a file another is changing.
let writing: Promise<unknown> = Promise.resolve();

export function updateConfig(
  root: string,
  workspace: WorkspaceEnv | null,
  change: ConfigChange,
) {
  const task = writing.then(() => write(root, workspace, change));
  writing = task.catch(() => {});
  return task;
}
