import type { RunController } from "@/features/toolbar/run/controller";
import { FailureBanner } from "@/features/toolbar/run/FailureBanner";
import { DeviceMenu, TargetMenu } from "@/features/toolbar/run/RunMenus";
import { RunStatusLine } from "@/features/toolbar/run/RunStatusLine";
import { reloadRun, run, runSummary } from "@/features/toolbar/run/session";
import { Button } from "@/ui/button";
import { Icon } from "@/ui/Icon";
import {
  FlashIcon,
  LeftToRightListBulletIcon,
  PlayIcon,
  RotateClockwiseIcon,
  StopIcon,
} from "@hugeicons/core-free-icons";
import { Show } from "solid-js";

const folderName = (path: string) =>
  (path.split("/").filter(Boolean).pop() ?? "").replace(
    /\.(xcworkspace|xcodeproj)$/,
    "",
  );

const shortPath = (path: string) => {
  const parts = path.split("/").filter(Boolean);
  return parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : path;
};

/** The run controls and their status, in the right panel. */
export function RunSection(props: { controller: RunController }) {
  const {
    project,
    status,
    busy,
    inProgress,
    reloadable,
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
  // A run stays on screen after its folder is left.
  const path = () => project()?.path ?? run()?.project ?? "";
  const name = () => project()?.name ?? folderName(path());
  // Stop acts on the running project, which may not be the one shown.
  const elsewhere = () => {
    const current = status();
    return current && current.project !== path()
      ? folderName(current.project)
      : undefined;
  };

  const phase = () => status()?.phase;
  const canRunAgain = () =>
    phase() === "running" && !reloadable() && !elsewhere();
  const failure = () => {
    const current = status();
    if (current?.phase !== "failed" || dismissed() === current.startedAt)
      return;
    return {
      at: current.startedAt,
      text: runSummary().firstError || current.error || "The run failed",
    };
  };
  const blocker = () => {
    if (inProgress() || canStart()) return;
    return devices()?.length ? "No compatible device" : listMessage();
  };

  return (
    <section
      aria-label="Run"
      class="flex flex-col gap-2 border-b border-border p-2"
    >
      <div class="flex items-center gap-2 border-b border-border px-2 pb-2">
        <div class="min-w-0 flex-1" title={path()}>
          <h2 class="truncate text-sm font-semibold">{name()}</h2>
          <p class="truncate text-[11px] text-muted-foreground">
            {shortPath(path())}
          </p>
        </div>
        <TargetMenu controller={props.controller} />
      </div>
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
              onClick={() => void reloadRun(false)}
            >
              <Icon icon={FlashIcon} size={14} strokeWidth={1.75} />
              Reload
            </Button>
            <Button
              variant="secondary"
              size="sm"
              class="min-w-0 flex-1 gap-1 px-1.5 text-xs"
              title="Hot restart"
              onClick={() => void reloadRun(true)}
            >
              <Icon icon={RotateClockwiseIcon} size={14} strokeWidth={1.75} />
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
      <Show when={status()}>
        {(current) => (
          <RunStatusLine
            status={current()}
            project={elsewhere()}
            onOpenLog={openLog}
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
      <Show when={status()}>
        <Button
          variant="ghost"
          size="sm"
          class="justify-start gap-2 text-xs aria-pressed:bg-muted"
          aria-pressed={logOpen() ? "true" : "false"}
          onClick={toggleLog}
        >
          <Icon icon={LeftToRightListBulletIcon} size={14} strokeWidth={1.75} />
          Logs
        </Button>
      </Show>
    </section>
  );
}
