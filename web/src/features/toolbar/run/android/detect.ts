import {
  type DetectedProject,
  joinPath,
  type ProjectFiles,
} from "@/features/toolbar/run/runner";

const SETTINGS = ["settings.gradle.kts", "settings.gradle"];
const BUILD = ["build.gradle.kts", "build.gradle"];

// The plugin by id or version catalog alias, or the setting only an app has.
const APP =
  /\bapplicationId\b|com\.android\.application|android[.-]?application\b/i;

const uncommented = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, "$1");

/** Folders of the modules a settings file includes. */
export function includedModules(settings: string): string[] {
  const lists = uncommented(settings).matchAll(
    /\binclude\b\s*\(?\s*((?:["'][^"'\n]+["']\s*,?\s*)+)/g,
  );
  return Array.from(lists).flatMap((list) =>
    Array.from(list[1].matchAll(/["']([^"']+)["']/g), (name) =>
      name[1].replace(/^:/, "").replaceAll(":", "/"),
    ),
  );
}

export function isAppBuild(build: string): boolean {
  // A root build file declares plugins for its modules with `apply false`.
  return uncommented(build)
    .split("\n")
    .some((line) => !/\bapply\s+false\b/.test(line) && APP.test(line));
}

/** Looks only at the Gradle project rooted in `folder`. */
export async function detectAndroidProject(
  folder: string,
  files: ProjectFiles,
): Promise<DetectedProject | null> {
  const names = await files.list(folder);
  const settingsName = SETTINGS.find((name) => names.includes(name));
  if (!settingsName) return null;
  const settings = (await files.read(joinPath(folder, settingsName))) ?? "";
  const modules = includedModules(settings);
  // `app` is the usual name, and the root is a project of its own.
  modules.sort((a, b) => Number(b === "app") - Number(a === "app"));
  for (const module of [...modules, ""]) {
    const dir = module ? joinPath(folder, module) : folder;
    for (const name of BUILD) {
      const build = await files.read(joinPath(dir, name));
      if (build && isAppBuild(build)) {
        const root = folder.replace(/\/+$/, "");
        return {
          name: root.split("/").pop() ?? root,
          path: root,
          project: module ? joinPath(root, module) : root,
        };
      }
    }
  }
  return null;
}
