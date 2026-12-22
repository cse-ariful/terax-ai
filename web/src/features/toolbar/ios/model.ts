import type { IosDevice } from "@/core/commands";

export type DeviceGroup = { label: string; devices: IosDevice[] };

export function groupDevices(devices: readonly IosDevice[]): DeviceGroup[] {
  const groups = new Map<string, IosDevice[]>();
  for (const device of devices) {
    const label =
      device.kind === "physical" ? "Devices" : `Simulators, iOS ${device.os}`;
    const group = groups.get(label);
    if (group) group.push(device);
    else groups.set(label, [device]);
  }
  return Array.from(groups, ([label, items]) => ({ label, devices: items }));
}

/** `devices` lists simulators newest iOS first. */
export function pickDevice(
  devices: readonly IosDevice[],
  remembered?: string,
): IosDevice | undefined {
  const usable = devices.filter((device) => !device.disabledReason);
  const simulators = usable.filter((device) => device.kind === "simulator");
  return (
    usable.find((device) => device.udid === remembered) ??
    simulators.find((device) => device.booted) ??
    simulators.find((device) => device.name.startsWith("iPhone")) ??
    usable.find((device) => device.kind === "physical") ??
    simulators[0]
  );
}
