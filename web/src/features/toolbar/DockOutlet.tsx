import { setDockOutlet } from "@/features/toolbar/dock";
import { onSettled } from "solid-js";

/** Where the bar goes while pinned to the toolbar. */
export function DockOutlet() {
  let element!: HTMLDivElement;
  onSettled(() => {
    setDockOutlet(element);
    return () => setDockOutlet(undefined);
  });
  // Takes no room of its own while the bar floats.
  return <div ref={element} class="contents" />;
}
