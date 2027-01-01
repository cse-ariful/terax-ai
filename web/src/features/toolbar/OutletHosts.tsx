import {
  setActionsOutlet,
  setCommandsOutlet,
  setRunOutlet,
} from "@/features/toolbar/outlets";
import { PanelGuide } from "@/features/toolbar/PanelGuide";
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
export function PanelOutlet(props: { wsl: boolean }) {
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
      <div class="peer flex min-h-0 flex-col gap-2.5 overflow-y-auto has-[[data-filled]]:flex-1 has-[section]:p-2">
        <div ref={run} class="contents" />
        <div ref={commands} class="contents" />
      </div>
      <PanelGuide wsl={props.wsl} />
    </>
  );
}
