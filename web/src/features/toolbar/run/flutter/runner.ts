import { IS_MAC } from "@/core/platform";
import { detectFlutterProject } from "@/features/toolbar/run/flutter/detect";
import type { Runner } from "@/features/toolbar/run/runner";

export const flutterRunner: Runner = {
  id: "flutter",
  target: { one: "Target", many: "Targets" },
  available: () => IS_MAC,
  detect: detectFlutterProject,
  // Listing targets only reads files.
  eagerTargets: true,
  prefers: (device) => device.name.startsWith("iPhone"),
  reloadable: true,
};
