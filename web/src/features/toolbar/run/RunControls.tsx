import { actionsOutlet, runOutlet } from "@/features/toolbar/outlets";
import type { ToolbarContext } from "@/features/toolbar/registry";
import { AddProject } from "@/features/toolbar/run/AddProject";
import {
  createRunController,
  type DeviceLists,
} from "@/features/toolbar/run/controller";
import { createListing } from "@/features/toolbar/run/listing";
import {
  logTarget,
  runOfTarget,
  setLogTarget,
} from "@/features/toolbar/run/logTarget";
import { createProjects } from "@/features/toolbar/run/projects";
import { RunSection } from "@/features/toolbar/run/RunSection";
import { runLog, runs } from "@/features/toolbar/run/session";
import { CIRCLE_BUTTON } from "@/ui/circle-button";
import { GROUP_CARD } from "@/ui/group-card";
import { Icon } from "@/ui/Icon";
import { PlusSignIcon } from "@hugeicons/core-free-icons";
import { Portal } from "@solidjs/web";
import { For, Loading, lazy, mapArray, Show } from "solid-js";

// Loaded on first open, with the editor code it builds on.
const LogPanel = lazy(() => import("@/features/toolbar/run/LogPanel"), {
  export: "LogPanel",
});

/** Owns the run state, and renders it into the right panel. */
export function RunControls(props: ToolbarContext) {
  const projects = createProjects(props);
  const lists: DeviceLists = {
    ios: createListing(),
    android: createListing(),
    flutter: createListing(),
  };
  // Keyed by app, so an app keeps its choices while the list changes.
  const controllers = mapArray(
    projects.items,
    (item) => createRunController(item, lists, projects),
    { keyed: (item) => item.id },
  );
  const title = (id: string) => {
    const name = runs().get(id)?.status.app.name;
    return name ? `${name} log` : "Run log";
  };

  return (
    <>
      <Show when={runOfTarget(logTarget())} keyed>
        {(id) => (
          <Loading>
            <LogPanel
              title={title(id)}
              log={runLog(id)}
              onClose={() => setLogTarget(undefined)}
            />
          </Loading>
        )}
      </Show>
      <Show when={actionsOutlet()} keyed>
        {(outlet) => (
          <Portal mount={outlet}>
            <Show when={projects.root()}>
              <button
                type="button"
                class={CIRCLE_BUTTON}
                title="Add project folder"
                aria-label="Add project folder"
                onClick={() => projects.setAdding(true)}
              >
                <Icon icon={PlusSignIcon} size={14} strokeWidth={2} />
              </button>
            </Show>
          </Portal>
        )}
      </Show>
      <Show when={projects.adding()}>
        <AddProject projects={projects} workspace={props.workspace} />
      </Show>
      <Show when={runOutlet()} keyed>
        {(outlet) => (
          <Portal mount={outlet}>
            <Show when={projects.error()}>
              {(error) => (
                <section
                  aria-label=".terax.yaml"
                  data-filled=""
                  class={[GROUP_CARD, "p-3"]}
                >
                  <h2 class="text-xs font-semibold text-destructive">
                    .terax.yaml could not be read
                  </h2>
                  <p class="text-[11px] break-words text-muted-foreground">
                    {error()}
                  </p>
                </section>
              )}
            </Show>
            <For each={controllers()}>
              {(controller) => (
                <RunSection
                  controller={controller}
                  onRemove={() => projects.remove(controller.item())}
                  onAllow={() => projects.allow(controller.item())}
                />
              )}
            </For>
          </Portal>
        )}
      </Show>
    </>
  );
}
