import { createSignal } from "solid-js";

/** The build's log. Any other target is a command's id. */
export const RUN_LOG = "run";

// One bottom panel, which the build and the commands take turns in.
const [logTarget, setLogTarget] = createSignal<string>();

export { logTarget, setLogTarget };
