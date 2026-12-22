import { createSignal } from "solid-js";

const OPEN_KEY = "terax.rightPanel.open";

function read() {
  try {
    return localStorage.getItem(OPEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function createRightPanel() {
  let current = read();
  const [open, setOpen] = createSignal(current);
  const set = (next: boolean) => {
    current = next;
    setOpen(next);
    try {
      localStorage.setItem(OPEN_KEY, next ? "1" : "0");
    } catch {
      /* storage may be unavailable */
    }
  };
  return { open, toggle: () => set(!current), close: () => set(false) };
}
