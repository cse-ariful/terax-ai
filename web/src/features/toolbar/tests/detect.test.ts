import { detectIosProject } from "@/features/toolbar/run/ios/detect";
import type { ProjectFiles } from "@/features/toolbar/run/runner";
import { describe, expect, test } from "vitest";

const IOS = "SDKROOT = iphoneos;";
const MACOS = "SDKROOT = macosx;";

function files(
  entries: string[],
  contents: Record<string, string>,
): ProjectFiles {
  return {
    list: async () => entries,
    read: async (path) => contents[path] ?? null,
  };
}

const project = (name: string, settings = IOS) => ({
  [`/w/App/${name}/project.pbxproj`]: settings,
});

describe("detectIosProject", () => {
  test("selects an iOS project", async () => {
    const found = await detectIosProject(
      "/w/App",
      files(["App.xcodeproj"], project("App.xcodeproj")),
    );
    const path = "/w/App/App.xcodeproj";
    expect(found).toEqual({ name: "App", path, project: path });
  });

  test("prefers the workspace and skips Pods", async () => {
    const found = await detectIosProject(
      "/w/App",
      files(["App.xcodeproj", "App.xcworkspace", "Pods"], {
        "/w/App/App.xcworkspace/contents.xcworkspacedata":
          '<FileRef location = "group:Pods/Pods.xcodeproj"/><FileRef location = "group:App.xcodeproj"/>',
        ...project("App.xcodeproj"),
      }),
    );
    expect(found?.path).toBe("/w/App/App.xcworkspace");
  });

  test.each([
    ["a macOS project", ["App.xcodeproj"], project("App.xcodeproj", MACOS)],
    ["a project in a subfolder", ["ios"], project("ios/App.xcodeproj")],
    ["a Swift package", ["Package.swift"], {}],
  ])("ignores %s", async (_label, entries, contents) => {
    expect(
      await detectIosProject("/w/App", files(entries, contents)),
    ).toBeNull();
  });

  test.each([
    [["Demo.xcodeproj", "App.xcodeproj"], "App"],
    [["beta.xcodeproj", "Alpha.xcodeproj"], "Alpha"],
  ])("picks among %j", async (entries, expected) => {
    const contents = Object.assign({}, ...entries.map((name) => project(name)));
    const found = await detectIosProject("/w/App", files(entries, contents));
    expect(found?.name).toBe(expected);
  });
});
