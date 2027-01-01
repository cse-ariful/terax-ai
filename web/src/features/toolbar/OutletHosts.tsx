import {
  setCommandsOutlet,
  setHeaderOutlet,
  setRunOutlet,
} from "@/features/toolbar/outlets";
import { onSettled } from "solid-js";

export function HeaderOutlet() {
  let element!: HTMLDivElement;
  onSettled(() => {
    setHeaderOutlet(element);
    return () => setHeaderOutlet(undefined);
  });
  // Takes no room of its own while there is nothing to run.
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
      <div class="peer min-h-0 overflow-y-auto has-[section]:flex-1">
        <div ref={run} />
        <div ref={commands} />
      </div>
      <p class="flex min-h-0 flex-1 items-center justify-center px-4 text-center text-xs text-muted-foreground peer-has-[section]:hidden">
        Nothing here yet.
      </p>
    </>
  );
}
