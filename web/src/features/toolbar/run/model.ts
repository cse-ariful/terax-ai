import type { RunDevice, RunKind, RunPlatform } from "@/core/commands";

export const KIND_LABEL: Record<RunKind, string> = {
  ios: "iOS",
  android: "Android",
  flutter: "Flutter",
};

/** In the order their tabs are shown. */
export const PLATFORM_LABEL: Record<RunPlatform, string> = {
  ios: "iOS",
  android: "Android",
  macos: "macOS",
  web: "Web",
};

/** The devices a project can use, where it says which platforms it targets. */
export function devicesFor(
  devices: readonly RunDevice[],
  platforms?: readonly RunPlatform[],
): RunDevice[] {
  return devices.filter(
    (device) =>
      !platforms || !device.platform || platforms.includes(device.platform),
  );
}

// The computer itself is the last resort: a phone app is meant for a phone.
const isHost = (device: RunDevice) =>
  device.platform === "macos" || device.platform === "web";

export type DeviceGroup = { label: string; devices: RunDevice[] };

export function groupDevices(devices: readonly RunDevice[]): DeviceGroup[] {
  const groups = new Map<string, RunDevice[]>();
  for (const device of devices) {
    const group = groups.get(device.group);
    if (group) group.push(device);
    else groups.set(device.group, [device]);
  }
  return Array.from(groups, ([label, items]) => ({ label, devices: items }));
}

/** `devices` lists simulators and emulators newest first. */
export function pickDevice(
  devices: readonly RunDevice[],
  remembered?: string,
  prefers?: (device: RunDevice) => boolean,
): RunDevice | undefined {
  const usable = devices.filter((device) => !device.disabledReason);
  const virtual = usable.filter((device) => device.isVirtual);
  return (
    usable.find((device) => device.id === remembered) ??
    virtual.find((device) => device.booted) ??
    (prefers && virtual.find(prefers)) ??
    usable.find((device) => !device.isVirtual && !isHost(device)) ??
    virtual[0] ??
    usable[0]
  );
}

/** A run's duration, as "0:36" or "1:02:05". */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const seconds = String(total % 60).padStart(2, "0");
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`;
}
