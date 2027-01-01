import { commands } from "@/core/commands";
import { resolveFolder } from "@/features/toolbar/commands/folder";
import { runOutlet } from "@/features/toolbar/outlets";
import { foldersKey, projectRoot } from "@/features/toolbar/projectRoot";
import type { ToolbarContext } from "@/features/toolbar/registry";
import {
  folderName,
  normalizePath,
  parseFolders,
} from "@/features/toolbar/run/folders";
import {
  logTarget,
  runTarget,
  setLogTarget,
} from "@/features/toolbar/run/logTarget";
import { projectFiles } from "@/features/toolbar/run/projectFiles";
import { type Detection, detectProject } from "@/features/toolbar/run/runners";
import { isActive, runs } from "@/features/toolbar/run/session";
import {
  createEffect,
  createMemo,
  createSignal,
  onSettled,
  untrack,
} from "solid-js";

/** An app with run controls of its own. */
export type ProjectItem = {
  /** The app's path, or the folder's where no app is found. */
  id: string;
  app: Detection | null;
  name: string;
  /** Set for a folder that was added, which can be removed. */
  folder?: string;
};

type Scan = { path: string; app: Detection | null };

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage may be unavailable */
  }
}

const folderOf = (typed: string) =>
  typed.trim().replace(/(?<=[^/])\/+$/, "") || ".";

/**
 * The apps that can be run: the one in the current folder, those in the
 * subfolders added to the project, and any still running from elsewhere.
 */
export function createProjects(props: ToolbarContext) {
  const [root, setRoot] = createSignal<string>();
  const [added, setAdded] = createSignal<string[]>([]);
  const [adding, setAdding] = createSignal(false);
  const [focused, setFocused] = createSignal(0);
  const [here, setHere] = createSignal<Detection | null>(null);
  const [scanned, setScanned] = createSignal<{
    base: string;
    folders: ReadonlyMap<string, Scan>;
  }>();

  const pathOf = async (base: string, folder: string) =>
    normalizePath(await resolveFolder(base, folder));

  async function scan(base: string, folder: string): Promise<Scan> {
    const workspace = props.workspace ?? null;
    const path = await pathOf(base, folder);
    // The user added it, so it is trusted like a folder a terminal opened in.
    await commands.workspaceAuthorize(path, workspace);
    const app = await detectProject(path, projectFiles(props.workspace));
    return { path, app };
  }

  /** The app in a folder being picked, which only reads it. */
  const inspect = async (typed: string) => {
    const base = root();
    if (!base) return null;
    const path = await pathOf(base, folderOf(typed));
    return detectProject(path, projectFiles(props.workspace));
  };

  // A project can be generated while the folder stays the same.
  onSettled(() => {
    const rescan = () => setFocused((count) => count + 1);
    window.addEventListener("focus", rescan);
    return () => window.removeEventListener("focus", rescan);
  });

  createEffect(
    () => ({
      folder: props.folder,
      workspace: props.workspace,
      focused: focused(),
      // Nothing is looked for while the panel is closed.
      shown: !!runOutlet(),
    }),
    ({ folder, workspace, shown }) => {
      if (!shown) return;
      let current = true;
      // The native runner builds on this computer only.
      if (!folder || workspace?.kind === "wsl") {
        setRoot(undefined);
        setHere(null);
      } else {
        void projectRoot(folder, workspace ?? null).then((next) => {
          if (current) setRoot(next);
        });
        const apply = (next: Detection | null) => {
          if (current) setHere(next);
        };
        detectProject(folder, projectFiles(workspace)).then(apply, () =>
          apply(null),
        );
      }
      return () => {
        current = false;
      };
    },
  );
  createEffect(root, (base) => {
    setAdded(base ? parseFolders(read(foldersKey(base))) : []);
    setAdding(false);
  });
  createEffect(
    () => ({
      base: root(),
      folders: added(),
      focused: focused(),
      shown: !!runOutlet(),
    }),
    ({ base, folders, shown }) => {
      if (!base || !shown) return;
      let current = true;
      const missing = (folder: string): Scan => ({
        path: normalizePath(`${base}/${folder}`),
        app: null,
      });
      void Promise.all(
        folders.map(
          async (folder) =>
            [
              folder,
              await scan(base, folder).catch(() => missing(folder)),
            ] as const,
        ),
      ).then((results) => {
        if (current) setScanned({ base, folders: new Map(results) });
      });
      return () => {
        current = false;
      };
    },
  );

  // A string, so that the log of a run does not rebuild the list.
  const running = createMemo(() =>
    Array.from(runs())
      .filter(([, run]) => isActive(run.status))
      .map(([id]) => id)
      .join("\n"),
  );

  const items = createMemo(() => {
    const listed = new Map<string, ProjectItem>();
    const results = scanned();
    const current = here();
    for (const folder of added()) {
      const found =
        results && results.base === root() && results.folders.get(folder);
      if (!found) continue;
      const id = found.app?.project.path ?? found.path;
      listed.set(id, {
        id,
        app: found.app,
        name: found.app?.project.name ?? folderName(found.path),
        folder,
      });
    }
    const own = current && !listed.has(current.project.path) ? current : null;
    const all: ProjectItem[] = own
      ? [
          { id: own.project.path, app: own, name: own.project.name },
          ...listed.values(),
        ]
      : Array.from(listed.values());
    const live = running();
    // One left behind stays listed until it ends.
    for (const id of live ? live.split("\n") : []) {
      const status = untrack(runs).get(id)?.status;
      if (!status || all.some((item) => item.id === id)) continue;
      all.push({
        id,
        app: { runner: status.runner, project: status.app },
        name: status.app.name,
      });
    }
    return all;
  });

  /** Adds a folder's app. Returns why it could not. */
  const add = async (typed: string) => {
    const base = root();
    if (!base) return "No folder is open";
    const folder = folderOf(typed);
    let found: Scan;
    try {
      found = await scan(base, folder);
    } catch {
      return "That folder could not be opened";
    }
    if (!found.app) return "No iOS, Android or Flutter app in that folder";
    // Read again before writing, as another window may have changed the list.
    const list = parseFolders(read(foldersKey(base)));
    let listed = false;
    for (const entry of list) {
      const path = normalizePath(await resolveFolder(base, entry));
      listed ||= path === found.path;
    }
    const next = listed ? list : [...list, folder];
    write(foldersKey(base), JSON.stringify(next));
    if (root() !== base) return;
    setAdded(next);
    setAdding(false);
  };

  const remove = (item: ProjectItem) => {
    const base = root();
    if (!base || item.folder === undefined) return;
    const next = parseFolders(read(foldersKey(base))).filter(
      (entry) => entry !== item.folder,
    );
    write(foldersKey(base), JSON.stringify(next));
    if (logTarget() === runTarget(item.id)) setLogTarget(undefined);
    setAdded(next);
  };

  return { root, items, inspect, add, remove, adding, setAdding };
}

export type Projects = ReturnType<typeof createProjects>;
