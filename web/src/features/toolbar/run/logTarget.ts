import { createSignal } from "solid-js";

const RUN_PREFIX = "run:";

/** An app's build log. Any other target is a command's id. */
export const runTarget = (id: string) => `${RUN_PREFIX}${id}`;

/** The app whose build log the target is, if it is one. */
export const runOfTarget = (target?: string) =>
  target?.startsWith(RUN_PREFIX) ? target.slice(RUN_PREFIX.length) : undefined;

// One bottom panel, which the builds and the commands take turns in.
const [logTarget, setLogTarget] = createSignal<string>();

export { logTarget, setLogTarget };
