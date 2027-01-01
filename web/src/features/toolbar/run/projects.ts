import { commands } from "@/core/commands";
import { resolveFolder } from "@/features/toolbar/commands/folder";
import {
  createProjectConfig,
  reportConfigError,
  updateConfig,
} from "@/features/toolbar/config/store";
import { appKey, isTrusted, trust } from "@/features/toolbar/config/trust";
import { runOutlet } from "@/features/toolbar/outlets";
import { projectRoot } from "@/features/toolbar/projectRoot";
import type { ToolbarContext } from "@/features/toolbar/registry";
import {
  folderName,
  normalizePath,
  relativeFolder,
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
  /** A folder outside the project, which waits to be allowed. */
  locked?: boolean;
  /** Names the app in the project's file. Unset for one of another project. */
  key?: string;
};

type Scan = { path: string; app: Detection | null; locked?: boolean };

const folderOf = (typed: string) =>
  typed.trim().replace(/(?<=[^/])\/+$/, "") || ".";

/**
 * The apps that can be run: the one in the current folder, those in the
 * subfolders added to the project, and any still running from elsewhere.
 */
export function createProjects(props: ToolbarContext) {
  const [root, setRoot] = createSignal<string>();
  const [adding, setAdding] = createSignal(false);
  const [focused, setFocused] = createSignal(0);
  const [here, setHere] = createSignal<Detection | null>(null);
  const [scanned, setScanned] = createSignal<{
    base: string;
    folders: ReadonlyMap<string, Scan>;
  }>();

  const config = createProjectConfig(root, () => props.workspace);
  const current = () => {
    const loaded = config();
    return loaded && loaded.root === root() ? loaded : undefined;
  };
  // A string, so that a change to the commands does not scan the apps again.
  const listedApps = createMemo(() => current()?.apps.join("\n") ?? "");
  const added = createMemo(() =>
    listedApps() ? listedApps().split("\n") : [],
  );

  // Kept apart, so that saving a pick does not scan the apps again.
  const local = createMemo(() => current()?.saved === false);

  const pathOf = async (base: string, folder: string) =>
    normalizePath(await resolveFolder(base, folder));

  /** Whether the folder is the project's own, following links. */
  const within = async (base: string, path: string) => {
    const [outer, inner] = await Promise.all(
      [base, path].map((each) =>
        commands.fsCanonicalize(each, props.workspace ?? null, null),
      ),
    );
    return inner === outer || inner.startsWith(`${outer}/`);
  };

  async function scan(
    base: string,
    folder: string,
    allowed: boolean,
  ): Promise<Scan> {
    const workspace = props.workspace ?? null;
    const path = await pathOf(base, folder);
    // The project's file can list any folder, so one outside is not trusted
    // until the user of this computer says so.
    if (!allowed && !(await within(base, path)))
      return { path, app: null, locked: true };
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
  createEffect(root, () => {
    setAdding(false);
  });
  createEffect(
    () => ({
      base: root(),
      folders: added(),
      // Without a file, every folder listed was added on this computer.
      local: local(),
      focused: focused(),
      shown: !!runOutlet(),
    }),
    ({ base, folders, local, shown }) => {
      if (!base || !shown) return;
      let live = true;
      const missing = (folder: string): Scan => ({
        path: normalizePath(`${base}/${folder}`),
        app: null,
      });
      void Promise.all(
        folders.map(
          async (folder) =>
            [
              folder,
              await scan(
                base,
                folder,
                local || isTrusted(base, appKey(folder)),
              ).catch(() => missing(folder)),
            ] as const,
        ),
      ).then((results) => {
        if (live) setScanned({ base, folders: new Map(results) });
      });
      return () => {
        live = false;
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
    const base = root();
    const keyOf = (path: string) =>
      base ? relativeFolder(base, path) : undefined;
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
        locked: found.locked,
        key: keyOf(id),
      });
    }
    const own = current && !listed.has(current.project.path) ? current : null;
    const all: ProjectItem[] = Array.from(listed.values());
    if (own) {
      const path = own.project.path;
      const key = keyOf(path);
      // The root is looked up apart from the app, and may still be the last one.
      const outside = key === ".." || key?.startsWith("../");
      all.unshift({
        id: path,
        app: own,
        name: own.project.name,
        key: outside ? undefined : key,
      });
    }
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
      found = await scan(base, folder, true);
    } catch {
      return "That folder could not be opened";
    }
    if (!found.app) return "No iOS, Android or Flutter app in that folder";
    let listed: string | undefined;
    for (const entry of added()) {
      const path = await pathOf(base, entry);
      if (path === found.path) listed = entry;
    }
    trust(base, appKey(listed ?? folder));
    if (listed) setFocused((count) => count + 1);
    else {
      try {
        await updateConfig(base, props.workspace ?? null, {
          kind: "addApp",
          folder,
        });
      } catch (error) {
        return `Could not save .terax.yaml: ${error instanceof Error ? error.message : String(error)}`;
      }
    }
    if (root() === base) setAdding(false);
  };

  const remove = (item: ProjectItem) => {
    const base = root();
    if (!base || item.folder === undefined) return;
    if (logTarget() === runTarget(item.id)) setLogTarget(undefined);
    void updateConfig(base, props.workspace ?? null, {
      kind: "removeApp",
      folder: item.folder,
      app: item.key,
    }).catch(reportConfigError);
  };

  /** What the project's file holds for one of an app's picks. */
  const setting = (item: ProjectItem, name: string) =>
    item.key === undefined ? undefined : current()?.settings[item.key]?.[name];

  /**
   * Writes a pick to the project's file, starting one if needed, and resolves
   * with whether it did. Undefined where the pick has no place in a file.
   */
  const save = (item: ProjectItem, name: string, value: string) => {
    const base = root();
    if (!base || item.key === undefined || current()?.error) return undefined;
    return updateConfig(base, props.workspace ?? null, {
      kind: "setSetting",
      app: item.key,
      name,
      value,
    }).then(
      () => true,
      (error) => {
        reportConfigError(error);
        return false;
      },
    );
  };

  /** Trusts a folder outside the project that its file lists. */
  const allow = (item: ProjectItem) => {
    const base = root();
    if (!base || item.folder === undefined) return;
    trust(base, appKey(item.folder));
    setFocused((count) => count + 1);
  };

  const error = () => current()?.error;

  return {
    root,
    items,
    inspect,
    add,
    remove,
    allow,
    setting,
    save,
    error,
    adding,
    setAdding,
  };
}

export type Projects = ReturnType<typeof createProjects>;
