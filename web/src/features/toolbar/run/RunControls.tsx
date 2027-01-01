import { headerOutlet, runOutlet } from "@/features/toolbar/outlets";
import type { ToolbarContext } from "@/features/toolbar/registry";
import { createRunController } from "@/features/toolbar/run/controller";
import { RunButton } from "@/features/toolbar/run/RunButton";
import { RunSection } from "@/features/toolbar/run/RunSection";
import { runLog } from "@/features/toolbar/run/session";
import { Portal } from "@solidjs/web";
import { Loading, lazy, Show } from "solid-js";

// Loaded on first open, with the editor code it builds on.
const LogPanel = lazy(() => import("@/features/toolbar/run/LogPanel"), {
  export: "LogPanel",
});

/** Owns the run state, and renders it into the header and the right panel. */
export function RunControls(props: ToolbarContext) {
  const controller = createRunController(props);
  const shown = () => !!controller.project() || controller.inProgress();
  return (
    <>
      <Show when={controller.logOpen()}>
        <Loading>
          <LogPanel
            title="Run log"
            log={runLog}
            onClose={() => controller.setLogOpen(false)}
          />
        </Loading>
      </Show>
      <Show when={shown()}>
        <Show when={headerOutlet()} keyed>
          {(outlet) => (
            <Portal mount={outlet}>
              <RunButton controller={controller} />
            </Portal>
          )}
        </Show>
        <Show when={runOutlet()} keyed>
          {(outlet) => (
            <Portal mount={outlet}>
              <RunSection controller={controller} />
            </Portal>
          )}
        </Show>
      </Show>
    </>
  );
}
