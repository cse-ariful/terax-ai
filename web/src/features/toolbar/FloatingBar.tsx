import {
  clampPosition,
  DEFAULT_POSITION,
  type Position,
  parsePosition,
  type Room,
} from "@/features/toolbar/position";
import { Icon } from "@/ui/Icon";
import { DragDropIcon } from "@hugeicons/core-free-icons";
import { createSignal, type Element, onSettled } from "solid-js";

const POSITION_KEY = "terax.toolbar.position";
const KEY_STEP = 16;

function storedPosition() {
  try {
    return parsePosition(localStorage.getItem(POSITION_KEY));
  } catch {
    return DEFAULT_POSITION;
  }
}

/** A capsule floating over its positioned parent, moved by its grip. */
export function FloatingBar(props: { label: string; children: Element }) {
  let bar!: HTMLElement;
  const [position, setPosition] = createSignal(storedPosition());
  const [room, setRoom] = createSignal<Room>();
  // Kept inside the area without forgetting where it was put.
  const shown = () => clampPosition(position(), room());
  let drag:
    | { pointer: number; x: number; y: number; from: Position; scale: number }
    | undefined;

  const move = (next: Position) => {
    const value = clampPosition(next, room());
    setPosition(value);
    try {
      localStorage.setItem(POSITION_KEY, JSON.stringify(value));
    } catch {
      /* storage may be unavailable */
    }
  };

  onSettled(() => {
    if (typeof ResizeObserver === "undefined") return;
    let area: HTMLElement | undefined;
    const observer = new ResizeObserver(() => {
      const parent = bar.offsetParent;
      if (!(parent instanceof HTMLElement)) return;
      // Observing twice would report again, without end.
      if (parent !== area) {
        area = parent;
        observer.observe(area);
      }
      setRoom({
        x: parent.clientWidth - bar.offsetWidth,
        y: parent.clientHeight - bar.offsetHeight,
      });
    });
    observer.observe(bar);
    return () => observer.disconnect();
  });

  return (
    <section
      ref={bar}
      aria-label={props.label}
      style={{ top: `${shown().top}px`, right: `${shown().right}px` }}
      class="absolute z-20 flex w-max items-center gap-0.5 rounded-full border border-foreground/15 bg-[color-mix(in_oklab,var(--foreground)_9%,var(--popover))] py-0.5 pr-1 pl-1 text-popover-foreground shadow-md select-none"
    >
      <button
        type="button"
        aria-label={`Move ${props.label.toLowerCase()}`}
        title="Drag to move, double-click to reset"
        class="flex h-7 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded-full text-foreground outline-none focus-visible:bg-foreground/10 active:cursor-grabbing"
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          const box = bar.getBoundingClientRect();
          drag = {
            pointer: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            from: shown(),
            // Pointer distances are zoomed, layout distances are not.
            scale: box.width ? bar.offsetWidth / box.width : 1,
          };
        }}
        onPointerMove={(event) => {
          if (event.pointerId !== drag?.pointer) return;
          move({
            top: drag.from.top + (event.clientY - drag.y) * drag.scale,
            right: drag.from.right - (event.clientX - drag.x) * drag.scale,
          });
        }}
        onPointerUp={() => (drag = undefined)}
        onLostPointerCapture={() => (drag = undefined)}
        onDblClick={() => move(DEFAULT_POSITION)}
        onKeyDown={(event) => {
          const step = {
            ArrowLeft: [0, KEY_STEP],
            ArrowRight: [0, -KEY_STEP],
            ArrowUp: [-KEY_STEP, 0],
            ArrowDown: [KEY_STEP, 0],
          }[event.key];
          if (!step) return;
          event.preventDefault();
          const [top, right] = step;
          move({ top: shown().top + top, right: shown().right + right });
        }}
      >
        <Icon icon={DragDropIcon} size={14} strokeWidth={2} />
      </button>
      {props.children}
    </section>
  );
}
