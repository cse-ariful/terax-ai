import { IS_MAC } from "@/core/platform";
import { detectIosProject } from "@/features/toolbar/run/ios/detect";
import type { Runner } from "@/features/toolbar/run/runner";

export const iosRunner: Runner = {
  id: "ios",
  target: { one: "Scheme", many: "Schemes" },
  available: () => IS_MAC,
  detect: detectIosProject,
  eagerTargets: true,
  prefers: (device) => device.name.startsWith("iPhone"),
};
