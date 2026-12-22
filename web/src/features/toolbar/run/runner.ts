import type {
  RunDevice,
  RunKind,
  RunPlatform,
  RunProject,
} from "@/core/commands";

export type ProjectFiles = {
  list: (dir: string) => Promise<readonly string[]>;
  read: (path: string) => Promise<string | null>;
};

export type DetectedProject = RunProject & {
  name: string;
  /** The platforms a cross-platform project has folders for. */
  platforms?: RunPlatform[];
};

export const joinPath = (dir: string, child: string) =>
  child.startsWith("/") ? child : `${dir.replace(/\/+$/, "")}/${child}`;

/** A kind of project the toolbar can run. The native side does the running. */
export type Runner = {
  id: RunKind;
  /** What the chooser beside the devices lists. */
  target: { one: string; many: string };
  available: () => boolean;
  /** Looks only at `folder` itself, never at its parents or subfolders. */
  detect: (
    folder: string,
    files: ProjectFiles,
  ) => Promise<DetectedProject | null>;
  /** Whether targets are listed on entering the folder, not only on demand. */
  eagerTargets: boolean;
  /** The simulator or emulator to fall back to when none is booted. */
  prefers?: (device: RunDevice) => boolean;
  /** Whether a running app takes hot reload and restart. */
  reloadable?: boolean;
};
