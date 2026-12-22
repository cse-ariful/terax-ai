import { writeClipboardText } from "@/core/textClipboard";
import { runLog } from "@/features/toolbar/ios/session";
import { Button } from "@/ui/button";
import { Icon } from "@/ui/Icon";
import { toast } from "@/ui/toast";
import { Cancel01Icon, Copy01Icon } from "@hugeicons/core-free-icons";
import { Portal } from "@solidjs/web";
import { createSignal, onSettled, Show } from "solid-js";

/** How close to the end still counts as following the output. */
const FOLLOW_SLACK = 24;
const HEIGHT_KEY = "terax.toolbar.ios.logHeight";
const DEFAULT_HEIGHT = 288;
const MIN_HEIGHT = 120;
/** The content above keeps at least the rest of the pane. */
const MAX_SHARE = 0.8;
const KEY_STEP = 24;

function LogText() {
  const [dropped, setDropped] = createSignal(runLog.dropped());
  let view!: HTMLDivElement;
  let text!: HTMLPreElement;
  let following = true;
  const scrollToEnd = () => {
    // An open menu closes on any scroll outside it.
    if (!document.querySelector("[data-menu-panel]"))
      view.scrollTop = view.scrollHeight;
  };

  // Text nodes are appended directly, so output never re-renders what is shown.
  onSettled(() => {
    text.append(...runLog.chunks);
    // Fires once on observing, then whenever the panel is resized.
    const resized = new ResizeObserver(() => {
      if (following) scrollToEnd();
    });
    resized.observe(view);
    const unsubscribe = runLog.subscribe((chunk, removed) => {
      if (chunk === null) text.replaceChildren();
      else text.append(chunk);
      for (let i = 0; i < removed; i += 1) text.firstChild?.remove();
      setDropped(runLog.dropped());
      if (following) scrollToEnd();
    });
    return () => {
      resized.disconnect();
      unsubscribe();
    };
  });

  return (
    <div
      ref={view}
      class="min-h-0 flex-1 overflow-auto px-3 py-2"
      onScroll={() => {
        following =
          view.scrollHeight - view.scrollTop - view.clientHeight < FOLLOW_SLACK;
      }}
    >
      <Show when={dropped()}>
        <p class="pb-1 text-[11px] text-muted-foreground">
          Older output was dropped.
        </p>
      </Show>
      <pre
        ref={text}
        class="whitespace-pre-wrap break-words font-mono text-[11px] leading-4 select-text"
      />
    </div>
  );
}

export function LogPanel(props: { title: string; onClose: () => void }) {
  const copy = () =>
    void writeClipboardText(runLog.chunks.join("")).then(
      () => toast("Log copied"),
      (error) => toast("Could not copy", { description: String(error) }),
    );

  // Docked in the content pane, which shrinks to make room and stops at the sidebar.
  const pane =
    document.querySelector("[data-terminal-stack]")?.parentElement ?? undefined;

  let panel!: HTMLElement;
  const [height, setHeight] = createSignal(
    Number(localStorage.getItem(HEIGHT_KEY)) || DEFAULT_HEIGHT,
  );
  let drag:
    | { pointer: number; y: number; height: number; scale: number }
    | undefined;
  const resize = (next: number) => {
    const max = (pane?.clientHeight ?? window.innerHeight) * MAX_SHARE;
    const value = Math.round(Math.max(MIN_HEIGHT, Math.min(next, max)));
    setHeight(value);
    localStorage.setItem(HEIGHT_KEY, String(value));
  };
  const endDrag = () => {
    drag = undefined;
  };

  return (
    <Portal mount={pane}>
      <section
        ref={panel}
        style={{ height: `${height()}px` }}
        aria-label="Run log"
        tabindex={-1}
        class="order-last flex max-h-[80%] shrink-0 flex-col overflow-hidden border-t border-border bg-card text-card-foreground"
        onKeyDown={(event) => {
          if (event.key === "Escape") props.onClose();
        }}
      >
        {/* biome-ignore lint/a11y/useSemanticElements: an hr cannot be a focusable resize handle. */}
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize run log"
          aria-valuemin={MIN_HEIGHT}
          aria-valuenow={height()}
          tabindex={0}
          class="h-1.5 shrink-0 cursor-ns-resize touch-none outline-none hover:bg-ring/40 focus-visible:bg-ring/70 active:bg-ring/70"
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            const box = panel.getBoundingClientRect();
            drag = {
              pointer: event.pointerId,
              y: event.clientY,
              height: panel.offsetHeight,
              // Pointer distances are zoomed, layout heights are not.
              scale: box.height ? panel.offsetHeight / box.height : 1,
            };
          }}
          onPointerMove={(event) => {
            if (drag?.pointer !== event.pointerId) return;
            resize(drag.height + (drag.y - event.clientY) * drag.scale);
          }}
          onPointerUp={endDrag}
          onLostPointerCapture={endDrag}
          onKeyDown={(event) => {
            const step = { ArrowUp: KEY_STEP, ArrowDown: -KEY_STEP }[event.key];
            if (step === undefined) return;
            event.preventDefault();
            resize(panel.offsetHeight + step);
          }}
        />
        <header class="flex h-8 shrink-0 items-center gap-2 border-b border-border pr-1 pl-3 text-xs">
          <span class="min-w-0 flex-1 truncate font-medium">{props.title}</span>
          <Button
            variant="ghost"
            size="icon-xs"
            title="Copy all"
            aria-label="Copy all"
            onClick={copy}
          >
            <Icon icon={Copy01Icon} size={13} strokeWidth={1.75} />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            title="Close"
            aria-label="Close run log"
            onClick={() => props.onClose()}
          >
            <Icon icon={Cancel01Icon} size={13} strokeWidth={1.75} />
          </Button>
        </header>
        <LogText />
      </section>
    </Portal>
  );
}
