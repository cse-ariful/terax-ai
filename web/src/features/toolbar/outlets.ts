import { createSignal } from "solid-js";

// Where the toolbar's extensions render. Each is absent while its host is hidden.
const [headerOutlet, setHeaderOutlet] = createSignal<HTMLElement>();
const [runOutlet, setRunOutlet] = createSignal<HTMLElement>();
const [commandsOutlet, setCommandsOutlet] = createSignal<HTMLElement>();

export {
  commandsOutlet,
  headerOutlet,
  runOutlet,
  setCommandsOutlet,
  setHeaderOutlet,
  setRunOutlet,
};
