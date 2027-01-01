import { formatElapsed } from "@/features/toolbar/run/model";
import { createEffect, createSignal } from "solid-js";

/** A duration that counts up until `end` is known. */
export function createElapsed(
  start: () => number,
  end: () => number | undefined,
) {
  const [now, setNow] = createSignal(Date.now());
  // Ticks only while something on screen is still running.
  createEffect(
    () => end() === undefined,
    (live) => {
      if (!live) return;
      setNow(Date.now());
      const timer = window.setInterval(() => setNow(Date.now()), 1000);
      return () => clearInterval(timer);
    },
  );
  return () => formatElapsed((end() ?? now()) - start());
}
