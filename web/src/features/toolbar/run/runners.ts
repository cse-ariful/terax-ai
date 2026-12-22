import { androidRunner } from "@/features/toolbar/run/android/runner";
import { flutterRunner } from "@/features/toolbar/run/flutter/runner";
import { iosRunner } from "@/features/toolbar/run/ios/runner";
import type {
  DetectedProject,
  ProjectFiles,
  Runner,
} from "@/features/toolbar/run/runner";

const runners: readonly Runner[] = [flutterRunner, iosRunner, androidRunner];

export type Detection = { runner: Runner; project: DetectedProject };

/** The first runner that finds a project of its kind in `folder`. */
export async function detectProject(
  folder: string,
  files: ProjectFiles,
): Promise<Detection | null> {
  for (const runner of runners) {
    if (!runner.available()) continue;
    const project = await runner.detect(folder, files).catch(() => null);
    if (project) return { runner, project };
  }
  return null;
}
