import { buildSharedExtensions } from "@/core/editor/extensions";
import type { createLogBuffer } from "@/features/toolbar/ios/logBuffer";
import {
  createLineFilter,
  type LogFilter,
  severity,
} from "@/features/toolbar/ios/logFilter";
import { standardKeymap } from "@codemirror/commands";
import { openSearchPanel, searchKeymap } from "@codemirror/search";
import {
  Compartment,
  EditorState,
  Prec,
  RangeSetBuilder,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  keymap,
  placeholder,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";

/** How close to the end still counts as following the output. */
const FOLLOW_SLACK = 24;

const LINE_MARKS = {
  error: Decoration.line({ class: "cm-log-error" }),
  warning: Decoration.line({ class: "cm-log-warning" }),
};

// Only visible lines are classified, so a long log costs nothing extra.
function markLines(view: EditorView): DecorationSet {
  const marks = new RangeSetBuilder<Decoration>();
  for (const { from, to } of view.visibleRanges) {
    for (let at = from; at <= to; ) {
      const line = view.state.doc.lineAt(at);
      const level = severity(line.text);
      if (level) marks.add(line.from, line.from, LINE_MARKS[level]);
      at = line.to + 1;
    }
  }
  return marks.finish();
}

const lineColors = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = markLines(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged)
        this.decorations = markLines(update.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

// The family and size come from the terminal's settings.
const layoutTheme = EditorView.theme({
  "&, &.cm-editor, &.cm-editor.cm-focused": { height: "100%", padding: "0" },
  ".cm-scroller": { fontFamily: "var(--run-log-font)", fontWeight: "500" },
});

const severityTheme = EditorView.baseTheme({
  ".cm-log-error": { color: "var(--destructive)" },
  "&light .cm-log-warning": { color: "#b45309" },
  "&dark .cm-log-warning": { color: "#fbbf24" },
});

/** A read-only view of the log that follows new output while at the end. */
export function createLogView(
  parent: HTMLElement,
  log: ReturnType<typeof createLogBuffer>,
) {
  const wrapping = new Compartment();
  let applied: LogFilter = { text: "", errorsOnly: false };
  let filter = createLineFilter(applied);
  /** What each buffered chunk added, so dropping one removes the same text. */
  let added: number[] = [];
  let following = true;

  const view = new EditorView({
    parent,
    state: EditorState.create({
      extensions: [
        Prec.high(layoutTheme),
        ...buildSharedExtensions(),
        severityTheme,
        lineColors,
        wrapping.of(EditorView.lineWrapping),
        keymap.of([...searchKeymap, ...standardKeymap]),
        EditorState.readOnly.of(true),
        EditorView.contentAttributes.of({ "aria-label": "Run log output" }),
        placeholder("Nothing to show"),
      ],
    }),
  });
  const scroller = view.scrollDOM;

  const scrollToEnd = () => {
    // An open menu closes on any scroll outside it.
    if (document.querySelector("[data-menu-panel]")) return;
    view.requestMeasure({
      key: scroller,
      read: () => null,
      write: () => {
        scroller.scrollTop = scroller.scrollHeight;
      },
    });
  };
  const replace = (text: string) => {
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: text },
    });
    if (following) scrollToEnd();
  };
  const load = () => {
    filter = createLineFilter(applied);
    const parts = log.chunks.map((chunk) => filter(chunk));
    added = parts.map((part) => part.length);
    replace(parts.join(""));
  };

  const onScroll = () => {
    following =
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <
      FOLLOW_SLACK;
  };
  scroller.addEventListener("scroll", onScroll);
  const resized = new ResizeObserver(() => {
    if (following) scrollToEnd();
  });
  resized.observe(parent);
  load();

  const unsubscribe = log.subscribe((chunk, removed) => {
    if (chunk === null) {
      following = true;
      load();
      return;
    }
    const text = filter(chunk);
    added.push(text.length);
    const cut = added.splice(0, removed).reduce((sum, size) => sum + size, 0);
    view.dispatch({
      changes: [
        { from: 0, to: cut },
        { from: view.state.doc.length, insert: text },
      ],
    });
    if (following) scrollToEnd();
  });

  return {
    setFilter(next: LogFilter) {
      applied = next;
      load();
    },
    setWrap(wrap: boolean) {
      view.dispatch({
        effects: wrapping.reconfigure(wrap ? EditorView.lineWrapping : []),
      });
    },
    find: () => void openSearchPanel(view),
    jumpToEnd() {
      following = true;
      scrollToEnd();
    },
    text: () => view.state.doc.toString(),
    destroy() {
      unsubscribe();
      resized.disconnect();
      scroller.removeEventListener("scroll", onScroll);
      view.destroy();
    },
  };
}
