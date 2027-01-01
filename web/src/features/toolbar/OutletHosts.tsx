import {
  setActionsOutlet,
  setCommandsOutlet,
  setRunOutlet,
} from "@/features/toolbar/outlets";
import { onSettled } from "solid-js";

/** Buttons in the right panel's title bar. */
export function ActionsOutlet() {
  let element!: HTMLDivElement;
  onSettled(() => {
    setActionsOutlet(element);
    return () => setActionsOutlet(undefined);
  });
  return <div ref={element} class="contents" />;
}

/** The right panel's sections, in the order shown. */
export function PanelOutlet() {
  let run!: HTMLDivElement;
  let commands!: HTMLDivElement;
  onSettled(() => {
    setRunOutlet(run);
    setCommandsOutlet(commands);
    return () => {
      setRunOutlet(undefined);
      setCommandsOutlet(undefined);
    };
  });
  return (
    <>
      <div class="peer flex min-h-0 flex-col gap-2.5 overflow-y-auto has-[section]:flex-1 has-[section]:p-2">
        <div ref={run} class="contents" />
        <div ref={commands} class="contents" />
      </div>
      <p class="flex min-h-0 flex-1 items-center justify-center px-4 text-center text-xs text-muted-foreground peer-has-[section]:hidden">
        Nothing here yet.
      </p>
    </>
  );
}
