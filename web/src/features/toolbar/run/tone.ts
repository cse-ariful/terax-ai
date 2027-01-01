import type { RunStatus } from "@/features/toolbar/run/session";

/** The status dot for a phase. A run that ended well needs none. */
export function phaseTone(phase?: RunStatus["phase"]): string | undefined {
  if (phase === "running") return "bg-emerald-500";
  if (phase === "failed") return "bg-destructive";
  if (phase === "building" || phase === "launching" || phase === "stopping")
    return "bg-amber-500 terax-blink";
}
