import type { RunDevice } from "@/core/commands";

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
    usable.find((device) => !device.isVirtual) ??
    virtual[0]
  );
}
