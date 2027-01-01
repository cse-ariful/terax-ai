import { writeClipboardText } from "@/core/textClipboard";
import { createTerminalVisualSettings } from "@/features/terminal/terminalSettings";
import type { createLogBuffer } from "@/features/toolbar/run/logBuffer";
import type { LogFilter } from "@/features/toolbar/run/logFilter";
import { createLogView } from "@/features/toolbar/run/logView";
import { Button } from "@/ui/button";
import { Icon } from "@/ui/Icon";
import { toast } from "@/ui/toast";
import {
  Alert02Icon,
  ArrowDownDoubleIcon,
  Cancel01Icon,
  Copy01Icon,
  Delete02Icon,
  Search01Icon,
  TextWrapIcon,
} from "@hugeicons/core-free-icons";
import { Portal } from "@solidjs/web";
import { createSignal, onSettled, Show } from "solid-js";

const HEIGHT_KEY = "terax.toolbar.run.logHeight";
const DEFAULT_HEIGHT = 288;
const MIN_HEIGHT = 120;
/** The content above keeps at least the rest of the pane. */
const MAX_SHARE = 0.8;
const KEY_STEP = 24;

function Tool(props: {
  label: string;
  icon: typeof Copy01Icon;
  pressed?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      title={props.label}
      aria-label={props.label}
      aria-pressed={
        props.pressed === undefined
          ? undefined
          : props.pressed
            ? "true"
            : "false"
      }
      class="aria-pressed:bg-accent aria-pressed:text-foreground"
      onClick={() => props.onClick()}
    >
      <Icon icon={props.icon} size={13} strokeWidth={1.75} />
    </Button>
  );
}

type LogView = ReturnType<typeof createLogView>;
type Log = ReturnType<typeof createLogBuffer>;

// A child of the portal, so its element exists by the time it settles.
function LogOutput(props: { log: Log; onView: (view: LogView) => void }) {
  // Unscaled, because the editor theme applies the app zoom itself.
  const { font } = createTerminalVisualSettings(false);
  let host!: HTMLDivElement;
  onSettled(() => {
    const view = createLogView(host, props.log);
    props.onView(view);
    return view.destroy;
  });
  return (
    <div
      ref={host}
      style={{
        "--editor-font-size": `${font().size}px`,
        "--run-log-font": font().family,
      }}
      class="zoom-exempt min-h-0 flex-1"
    />
  );
}

export function LogPanel(props: {
  title: string;
  log: Log;
  onClose: () => void;
}) {
  let log: LogView | undefined;
  const [filter, setFilter] = createSignal<LogFilter>({
    text: "",
    errorsOnly: false,
  });
  const [wrap, setWrap] = createSignal(true);
  const [dropped, setDropped] = createSignal(props.log.dropped());
  onSettled(() => props.log.subscribe(() => setDropped(props.log.dropped())));
  const applyFilter = (next: LogFilter) => {
    setFilter(next);
    log?.setFilter(next);
  };

  const copy = () =>
    void writeClipboardText(log?.text() ?? "").then(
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
        aria-label={props.title}
        data-run-log=""
        tabindex={-1}
        class="order-last flex max-h-[80%] shrink-0 flex-col overflow-hidden border-t border-border bg-card text-card-foreground"
        onKeyDown={(event) => {
          // The find bar and the filter box handle their own keys first.
          if (event.defaultPrevented) return;
          if (event.key === "Escape") props.onClose();
          if (event.key === "f" && event.metaKey) {
            event.preventDefault();
            log?.find();
          }
        }}
      >
        {/* biome-ignore lint/a11y/useSemanticElements: an hr cannot be a focusable resize handle. */}
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize log"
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
          <input
            type="search"
            value={filter().text}
            placeholder="Filter lines"
            aria-label="Filter lines"
            spellcheck={false}
            class="h-6 w-44 min-w-0 rounded-md border border-border bg-background px-2 text-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring"
            onInput={(event) =>
              applyFilter({ ...filter(), text: event.currentTarget.value })
            }
            onKeyDown={(event) => {
              if (event.key !== "Escape" || !event.currentTarget.value) return;
              event.preventDefault();
              event.currentTarget.value = "";
              applyFilter({ ...filter(), text: "" });
            }}
          />
          <Tool
            label="Errors only"
            icon={Alert02Icon}
            pressed={filter().errorsOnly}
            onClick={() =>
              applyFilter({ ...filter(), errorsOnly: !filter().errorsOnly })
            }
          />
          <Tool label="Find" icon={Search01Icon} onClick={() => log?.find()} />
          <Tool
            label="Wrap lines"
            icon={TextWrapIcon}
            pressed={wrap()}
            onClick={() => {
              const next = !wrap();
              setWrap(next);
              log?.setWrap(next);
            }}
          />
          <Tool
            label="Jump to latest"
            icon={ArrowDownDoubleIcon}
            onClick={() => log?.jumpToEnd()}
          />
          <Tool
            label="Clear"
            icon={Delete02Icon}
            onClick={() => props.log.clear()}
          />
          <Tool label="Copy shown lines" icon={Copy01Icon} onClick={copy} />
          <Tool
            label="Close log"
            icon={Cancel01Icon}
            onClick={() => props.onClose()}
          />
        </header>
        <Show when={dropped()}>
          <p class="px-3 py-1 text-[11px] text-muted-foreground">
            Older output was dropped.
          </p>
        </Show>
        <LogOutput
          log={props.log}
          onView={(view) => {
            log = view;
          }}
        />
      </section>
    </Portal>
  );
}
