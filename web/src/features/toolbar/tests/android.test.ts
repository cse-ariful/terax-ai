import {
  detectAndroidProject,
  includedModules,
  isAppBuild,
} from "@/features/toolbar/run/android/detect";
import type { ProjectFiles } from "@/features/toolbar/run/runner";
import { describe, expect, test } from "vitest";

function files(contents: Record<string, string>): ProjectFiles {
  return {
    list: async (dir) =>
      Object.keys(contents)
        .filter((path) => path.startsWith(`${dir}/`))
        .map((path) => path.slice(dir.length + 1).split("/")[0]),
    read: async (path) => contents[path] ?? null,
  };
}

test("reads included modules in either syntax", () => {
  const settings = `
    // include(":old")
    include(":app",
        ":core:data")
    include ':wear'
    includeBuild("build-logic")
  `;
  expect(includedModules(settings)).toEqual(["app", "core/data", "wear"]);
});

test.each([
  ['id("com.android.application")', true],
  ["apply plugin: 'com.android.application'", true],
  ["alias(libs.plugins.android.application)", true],
  ["alias(libs.plugins.androidApplication)", true],
  ["alias(libs.plugins.android.application) apply false", false],
  ['id("com.android.library")', false],
])("tells an app module by %s", (build, expected) => {
  expect(isAppBuild(build)).toBe(expected);
});

describe("detectAndroidProject", () => {
  const app = 'id("com.android.application")';

  test("points at the app module", async () => {
    const found = await detectAndroidProject(
      "/w/shop",
      files({
        "/w/shop/settings.gradle.kts": 'include(":lib", ":app")',
        "/w/shop/lib/build.gradle.kts": 'id("com.android.library")',
        "/w/shop/app/build.gradle.kts": app,
      }),
    );
    expect(found).toEqual({
      name: "shop",
      path: "/w/shop",
      project: "/w/shop/app",
    });
  });

  test("ignores a Gradle project without an app", async () => {
    const found = await detectAndroidProject(
      "/w/lib",
      files({
        "/w/lib/settings.gradle": "",
        "/w/lib/build.gradle": "apply plugin: 'java'",
      }),
    );
    expect(found).toBeNull();
  });
});
