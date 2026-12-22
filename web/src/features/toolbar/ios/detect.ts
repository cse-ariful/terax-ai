export type IosProject = {
  name: string;
  /** The workspace or project to build. */
  path: string;
  /** The iOS project, which may be the same as `path`. */
  project: string;
};

export type ProjectFiles = {
  list: (dir: string) => Promise<readonly string[]>;
  read: (path: string) => Promise<string | null>;
};

const IOS_MARKER =
  /\bSDKROOT\s*=\s*"?iphoneos|\bIPHONEOS_DEPLOYMENT_TARGET\s*=|\bSUPPORTED_PLATFORMS\s*=[^;]*iphoneos/;

const join = (dir: string, child: string) =>
  child.startsWith("/") ? child : `${dir.replace(/\/+$/, "")}/${child}`;

const stem = (name: string) => name.replace(/\.[^.]+$/, "");

export function projectCandidates(
  folder: string,
  names: readonly string[],
): string[] {
  const folderName = folder.split(/[\\/]/).filter(Boolean).pop()?.toLowerCase();
  const rank = (name: string) =>
    stem(name).toLowerCase() === folderName ? 0 : 1;
  const ofType = (suffix: string) =>
    names
      .filter((name) => name.endsWith(suffix))
      .sort(
        (a, b) =>
          rank(a) - rank(b) ||
          a.localeCompare(b, undefined, { sensitivity: "base" }),
      );
  return [...ofType(".xcworkspace"), ...ofType(".xcodeproj")];
}

export function workspaceProjects(xml: string): string[] {
  return Array.from(
    xml.matchAll(
      /location\s*=\s*"(?:group|container|absolute):([^"]+\.xcodeproj)"/g,
    ),
    (match) => match[1],
  ).filter((path) => path.split("/").pop() !== "Pods.xcodeproj");
}

/** Looks only at `folder` itself, never at its parents or subfolders. */
export async function detectIosProject(
  folder: string,
  files: ProjectFiles,
): Promise<IosProject | null> {
  for (const name of projectCandidates(folder, await files.list(folder))) {
    const path = join(folder, name);
    const projects = name.endsWith(".xcodeproj")
      ? [path]
      : workspaceProjects(
          (await files.read(join(path, "contents.xcworkspacedata"))) ?? "",
        ).map((project) => join(folder, project));
    for (const project of projects) {
      const settings = await files.read(join(project, "project.pbxproj"));
      if (settings && IOS_MARKER.test(settings)) {
        return { name: stem(name), path, project };
      }
    }
  }
  return null;
}
