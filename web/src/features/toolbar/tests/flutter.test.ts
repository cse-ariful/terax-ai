import { detectFlutterProject } from "@/features/toolbar/run/flutter/detect";
import type { ProjectFiles } from "@/features/toolbar/run/runner";
import { describe, expect, it } from "vitest";

const APP = "name: demo\ndependencies:\n  flutter:\n    sdk: flutter\n";

const files = (
  folders: Record<string, string[]>,
  pubspec = APP,
): ProjectFiles => ({
  list: async (dir) => folders[dir] ?? [],
  read: async (path) => (path === "/demo/pubspec.yaml" ? pubspec : null),
});

describe("detectFlutterProject", () => {
  const app = {
    "/demo": ["pubspec.yaml", "lib", "ios", "android"],
    "/demo/lib": ["main_dev.dart"],
  };

  it("finds an app with any main entry point", async () => {
    await expect(detectFlutterProject("/demo", files(app))).resolves.toEqual({
      name: "demo",
      path: "/demo",
      project: "/demo",
      platforms: ["ios", "android"],
    });
  });

  it("ignores packages and plain Dart projects", async () => {
    const pack = { ...app, "/demo/lib": ["demo.dart"] };
    await expect(
      detectFlutterProject("/demo", files(pack)),
    ).resolves.toBeNull();
    await expect(
      detectFlutterProject("/demo", files(app, "name: demo\n")),
    ).resolves.toBeNull();
  });
});
