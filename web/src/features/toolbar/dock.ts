import { createSignal } from "solid-js";

const DOCK_KEY = "terax.toolbar.docked";

function storedDocked() {
  try {
    return localStorage.getItem(DOCK_KEY) === "1";
  } catch {
    return false;
  }
}

const [docked, setDocked] = createSignal(storedDocked());
/** The toolbar's place for the bar, absent while the toolbar is hidden. */
const [dockOutlet, setDockOutlet] = createSignal<HTMLElement>();

/** Whether the bar is in the toolbar now, not only pinned to it. */
const [barDocked, setBarDocked] = createSignal(false);

export { barDocked, docked, dockOutlet, setBarDocked, setDockOutlet };

export function toggleDocked() {
  const next = !docked();
  setDocked(next);
  try {
    localStorage.setItem(DOCK_KEY, next ? "1" : "0");
  } catch {
    /* storage may be unavailable */
  }
}
