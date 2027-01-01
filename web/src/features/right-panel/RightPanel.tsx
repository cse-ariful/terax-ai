import {
  beginTerminalResizeInteraction,
  endTerminalResizeInteraction,
} from "@/core/terminalResizeInteraction";
import { CIRCLE_BUTTON } from "@/ui/circle-button";
import { Icon } from "@/ui/Icon";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { createSignal, type Element, onSettled } from "solid-js";

const WIDTH_KEY = "terax.rightPanel.width";
const DEFAULT_WIDTH = 320;
const MIN_WIDTH = 220;
const MAX_WIDTH = 640;
const KEY_STEP = 24;

const clamp = (width: number) =>
  Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)));

function storedWidth() {
  try {
    return clamp(Number(localStorage.getItem(WIDTH_KEY)) || DEFAULT_WIDTH);
  } catch {
    return DEFAULT_WIDTH;
  }
}

export function RightPanel(props: {
  onClose: () => void;
  /** Buttons beside Close. */
  actions?: Element;
  children: Element;
}) {
  let panel!: HTMLElement;
  const gesture = {};
  onSettled(() => () => endTerminalResizeInteraction(gesture));
  const [width, setWidth] = createSignal(storedWidth());
  let drag:
    | { pointer: number; x: number; width: number; scale: number }
    | undefined;
  const resize = (next: number) => {
    const value = clamp(next);
    setWidth(value);
    try {
      localStorage.setItem(WIDTH_KEY, String(value));
    } catch {
      /* storage may be unavailable */
    }
  };
  const endDrag = () => {
    drag = undefined;
    endTerminalResizeInteraction(gesture);
  };

  return (
    <aside
      ref={panel}
      style={{ width: `${width()}px` }}
      aria-label="Quick Run Actions"
      class="relative h-full min-h-0 max-w-[50%] shrink-0 pr-2"
    >
      {/* biome-ignore lint/a11y/useSemanticElements: an hr cannot be a focusable resize handle. */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Right panel width"
        aria-valuemin={MIN_WIDTH}
        aria-valuemax={MAX_WIDTH}
        aria-valuenow={width()}
        tabindex={0}
        class="absolute inset-y-0 -left-1.5 w-1.5 cursor-ew-resize touch-none rounded-full outline-none hover:bg-border focus-visible:bg-ring/70 active:bg-border"
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          // Terminals resize once, on release.
          beginTerminalResizeInteraction(gesture);
          const box = panel.getBoundingClientRect();
          drag = {
            pointer: event.pointerId,
            x: event.clientX,
            width: panel.offsetWidth,
            // Pointer distances are zoomed, layout widths are not.
            scale: box.width ? panel.offsetWidth / box.width : 1,
          };
        }}
        onPointerMove={(event) => {
          if (drag?.pointer !== event.pointerId) return;
          resize(drag.width + (drag.x - event.clientX) * drag.scale);
        }}
        onPointerUp={endDrag}
        onLostPointerCapture={endDrag}
        onKeyDown={(event) => {
          const step = { ArrowLeft: KEY_STEP, ArrowRight: -KEY_STEP }[
            event.key
          ];
          if (step === undefined) return;
          event.preventDefault();
          resize(panel.offsetWidth + step);
        }}
      />
      <div class="terax-pane flex h-full min-h-0 flex-col">
        <header class="flex h-8 shrink-0 items-center justify-between gap-1 border-b border-border pr-1 pl-3 text-xs">
          <span class="min-w-0 flex-1 truncate font-medium">
            Quick Run Actions
          </span>
          {props.actions}
          <button
            type="button"
            class={CIRCLE_BUTTON}
            title="Close"
            aria-label="Close right panel"
            onClick={() => props.onClose()}
          >
            <Icon icon={Cancel01Icon} size={14} strokeWidth={2} />
          </button>
        </header>
        {props.children}
      </div>
    </aside>
  );
}
