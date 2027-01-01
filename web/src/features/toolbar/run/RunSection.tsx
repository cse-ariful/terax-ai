import type { RunController } from "@/features/toolbar/run/controller";
import { FailureBanner } from "@/features/toolbar/run/FailureBanner";
import { KIND_LABEL } from "@/features/toolbar/run/model";
import { DeviceMenu, TargetMenu } from "@/features/toolbar/run/RunMenus";
import { RunStatusLine } from "@/features/toolbar/run/RunStatusLine";
import { Button } from "@/ui/button";
import { CIRCLE_BUTTON } from "@/ui/circle-button";
import { AlertDialog } from "@/ui/dialog";
import { GROUP_CARD, GROUP_HEADER } from "@/ui/group-card";
import { Icon } from "@/ui/Icon";
import {
  Cancel01Icon,
  FlashIcon,
  PlayIcon,
  RotateClockwiseIcon,
  StopIcon,
} from "@hugeicons/core-free-icons";
import { createSignal, Show } from "solid-js";

const shortPath = (path: string) => {
  const parts = path.split("/").filter(Boolean);
  return parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : path;
};

/** One app's run controls and status, in the right panel. */
export function RunSection(props: {
  controller: RunController;
  onRemove: () => void;
  onAllow: () => void;
}) {
  const {
    item,
    project,
    status,
    summary,
    busy,
    inProgress,
    reloadable,
    reload,
    canStart,
    toggleRun,
    start,
    selected,
    devices,
    listMessage,
    logOpen,
    setLogOpen,
    toggleLog,
    dismissed,
    setDismissed,
  } = props.controller;
  const openLog = () => setLogOpen(true);
  /** Whether the remove button is waiting to be confirmed. */
  const [removing, setRemoving] = createSignal(false);
  const path = () => project()?.path ?? item().id;
  const runnable = () => !!project() || inProgress();
  const kind = () => item().app?.runner.id;

  const phase = () => status()?.phase;
  const canRunAgain = () => phase() === "running" && !reloadable();
  const failure = () => {
    const current = status();
    if (current?.phase !== "failed" || dismissed() === current.startedAt)
      return;
    return {
      at: current.startedAt,
      text: summary().firstError || current.error || "The run failed",
    };
  };
  const blocker = () => {
    if (inProgress() || canStart()) return;
    return devices()?.length ? "No compatible device" : listMessage();
  };

  return (
    <section aria-label={`Run ${item().name}`} class={GROUP_CARD}>
      <div
        class={`${GROUP_HEADER} rounded-t-[11px] border-b border-border py-2 pl-3`}
      >
        <div class="min-w-0 flex-1" title={path()}>
          <h2 class="truncate text-sm font-semibold">{item().name}</h2>
          <p class="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
            <Show when={kind()}>
              {(id) => (
                <span class="shrink-0 rounded bg-foreground/[0.08] px-1 text-[10px] font-medium">
                  {KIND_LABEL[id()]}
                </span>
              )}
            </Show>
            <span class="truncate">{item().folder ?? shortPath(path())}</span>
          </p>
        </div>
        <Show when={runnable()}>
          <TargetMenu controller={props.controller} />
        </Show>
        <Show when={item().folder !== undefined}>
          <button
            type="button"
            class={CIRCLE_BUTTON}
            title="Remove from the panel"
            aria-label={`Remove ${item().name}`}
            onClick={() => setRemoving(true)}
          >
            <Icon icon={Cancel01Icon} size={14} strokeWidth={2} />
          </button>
        </Show>
      </div>
      <div class="flex flex-col gap-2 p-1.5">
        <Show when={removing()}>
          <AlertDialog
            title={`Remove ${item().name}?`}
            description={
              inProgress()
                ? "It is taken out of .terax.yaml, and stays listed until its run ends."
                : "It is taken out of .terax.yaml. The folder itself is not touched."
            }
            onDismiss={() => setRemoving(false)}
          >
            <div class="flex justify-end gap-2">
              <Button
                data-dialog-initial-focus
                variant="ghost"
                onClick={() => setRemoving(false)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  setRemoving(false);
                  props.onRemove();
                }}
              >
                Remove
              </Button>
            </div>
          </AlertDialog>
        </Show>
        <Show when={item().locked}>
          <div class="flex items-center gap-2 px-2">
            <p class="min-w-0 flex-1 text-[11px] text-muted-foreground">
              This folder is outside the project.
            </p>
            <Button
              size="xs"
              variant="secondary"
              onClick={() => props.onAllow()}
            >
              Allow
            </Button>
          </div>
        </Show>
        <Show when={!runnable() && !item().locked}>
          <p class="px-2 text-[11px] text-muted-foreground">
            No iOS, Android or Flutter app found in this folder.
          </p>
        </Show>
        <Show when={runnable()}>
          <DeviceMenu controller={props.controller} />
          <div class="flex items-center gap-1">
            <Show
              when={inProgress()}
              fallback={
                <Button
                  size="sm"
                  class="min-w-0 flex-1 gap-1.5 text-xs"
                  disabled={!canStart()}
                  onClick={start}
                >
                  <Icon
                    icon={PlayIcon}
                    size={14}
                    strokeWidth={1.75}
                    fill="currentColor"
                    class="size-3.5"
                  />
                  <span class="truncate">
                    {selected() ? `Run on ${selected()?.name}` : "Run"}
                  </span>
                </Button>
              }
            >
              <Button
                variant="destructive"
                size="sm"
                class="min-w-0 flex-1 gap-1.5 text-xs"
                disabled={phase() === "stopping"}
                onClick={toggleRun}
              >
                <Icon
                  icon={StopIcon}
                  size={14}
                  strokeWidth={1.75}
                  fill="currentColor"
                  class={busy() ? "size-3.5 terax-blink" : "size-3.5"}
                />
                Stop
              </Button>
              <Show when={reloadable()}>
                <Button
                  variant="secondary"
                  size="sm"
                  class="min-w-0 flex-1 gap-1 px-1.5 text-xs"
                  title="Hot reload"
                  onClick={() => reload(false)}
                >
                  <Icon icon={FlashIcon} size={14} strokeWidth={1.75} />
                  Reload
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  class="min-w-0 flex-1 gap-1 px-1.5 text-xs"
                  title="Hot restart"
                  onClick={() => reload(true)}
                >
                  <Icon
                    icon={RotateClockwiseIcon}
                    size={14}
                    strokeWidth={1.75}
                  />
                  Restart
                </Button>
              </Show>
              <Show when={canRunAgain()}>
                <Button
                  variant="secondary"
                  size="sm"
                  class="min-w-0 flex-1 gap-1.5 text-xs"
                  title="Stop, rebuild and relaunch"
                  disabled={!canStart()}
                  onClick={start}
                >
                  <Icon icon={PlayIcon} size={14} strokeWidth={1.75} />
                  Run Again
                </Button>
              </Show>
            </Show>
          </div>
          <Show when={blocker()}>
            {(text) => (
              <p class="px-2 text-[11px] [overflow-wrap:anywhere] text-muted-foreground">
                {text()}
              </p>
            )}
          </Show>
        </Show>
        <Show when={status()}>
          {(current) => (
            <RunStatusLine
              status={current()}
              summary={summary()}
              logOpen={logOpen()}
              onToggleLog={toggleLog}
            />
          )}
        </Show>
        <Show when={failure()}>
          {(failed) => (
            <FailureBanner
              text={failed().text}
              onOpenLog={openLog}
              onDismiss={() => setDismissed(failed().at)}
            />
          )}
        </Show>
      </div>
    </section>
  );
}
