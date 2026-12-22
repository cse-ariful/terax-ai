import type { RunDevice } from "@/core/commands";
import { groupDevices, pickDevice } from "@/features/toolbar/run/model";
import { describe, expect, test } from "vitest";

function device(id: string, patch: Partial<RunDevice> = {}): RunDevice {
  return {
    id,
    name: "iPhone",
    group: "Simulators, iOS 27.0",
    isVirtual: true,
    booted: false,
    disabledReason: null,
    platform: null,
    ...patch,
  };
}

const phone = device("phone", { group: "Devices", isVirtual: false });
const pad = device("pad", { name: "iPad Air" });
const newest = device("newest");
const booted = device("booted", {
  group: "Simulators, iOS 18.6",
  booted: true,
});
const iPhone = (d: RunDevice) => d.name.startsWith("iPhone");

describe("pickDevice", () => {
  test.each([
    ["the remembered device", [pad, newest, booted], "pad", "pad"],
    ["a booted simulator", [pad, newest, booted], "gone", "booted"],
    ["the newest iPhone", [phone, pad, newest], undefined, "newest"],
    ["a physical device", [phone, pad], undefined, "phone"],
  ])("prefers %s", (_label, devices, remembered, expected) => {
    expect(pickDevice(devices, remembered, iPhone)?.id).toBe(expected);
  });

  test("never picks a disabled device", () => {
    const old = device("old", { disabledReason: "Not connected" });
    expect(pickDevice([old], "old")).toBeUndefined();
  });
});

test("groups devices apart from each simulator runtime", () => {
  const labels = groupDevices([phone, newest, booted]).map((g) => g.label);
  expect(labels).toEqual([
    "Devices",
    "Simulators, iOS 27.0",
    "Simulators, iOS 18.6",
  ]);
});
