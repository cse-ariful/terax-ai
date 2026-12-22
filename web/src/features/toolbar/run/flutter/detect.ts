import type { RunPlatform } from "@/core/commands";
import { PLATFORM_LABEL } from "@/features/toolbar/run/model";
import {
  type DetectedProject,
  joinPath,
  type ProjectFiles,
} from "@/features/toolbar/run/runner";

const FLUTTER_SDK = /^\s+sdk:\s*["']?flutter\b/m;
const ENTRY = /^main(_.*)?\.dart$/;

/** An app, not a package: it has an entry point and a platform to run on. */
export async function detectFlutterProject(
  folder: string,
  files: ProjectFiles,
): Promise<DetectedProject | null> {
  const names = await files.list(folder);
  if (!names.includes("pubspec.yaml") || !names.includes("lib")) return null;
  // Each platform lives in a folder of the same name.
  const platforms = (Object.keys(PLATFORM_LABEL) as RunPlatform[]).filter(
    (platform) => names.includes(platform),
  );
  if (!platforms.length) return null;
  const pubspec = await files.read(joinPath(folder, "pubspec.yaml"));
  if (!pubspec || !FLUTTER_SDK.test(pubspec)) return null;
  const sources = await files.list(joinPath(folder, "lib"));
  if (!sources.some((name) => ENTRY.test(name))) return null;
  const root = folder.replace(/\/+$/, "");
  return {
    name: root.split("/").pop() ?? root,
    path: root,
    project: root,
    platforms,
  };
}
