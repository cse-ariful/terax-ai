import { IS_MAC } from "@/core/platform";
import { detectAndroidProject } from "@/features/toolbar/run/android/detect";
import type { Runner } from "@/features/toolbar/run/runner";

export const androidRunner: Runner = {
  id: "android",
  target: { one: "Variant", many: "Variants" },
  available: () => IS_MAC,
  detect: detectAndroidProject,
  // Listing variants runs the project's build scripts.
  eagerTargets: false,
};
