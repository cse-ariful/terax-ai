import { matchFolders, splitFolder } from "@/features/toolbar/commands/model";
import { Icon } from "@/ui/Icon";
import { Input } from "@/ui/input";
import { Folder01Icon } from "@hugeicons/core-free-icons";
import {
  createEffect,
  createSignal,
  createUniqueId,
  For,
  Show,
} from "solid-js";

/** A folder path that completes from the folders on disk as it is typed. */
export function FolderInput(props: {
  ref: (input: HTMLInputElement) => void;
  value: string;
  placeholder?: string;
  /** Folder names inside `parent`, which is relative to the project's root. */
  list: (parent: string) => Promise<readonly string[]>;
  class?: string;
  /** Lists the folders under the field for good, as a dialog does. */
  inline?: boolean;
  onChange?: (value: string) => void;
}) {
  let input!: HTMLInputElement;
  let popup: HTMLDivElement | undefined;
  const id = createUniqueId();
  const [text, setText] = createSignal(props.value);
  const [open, setOpen] = createSignal(false);
  /** The highlighted folder. None until asked for, so Enter still saves. */
  const [active, setActive] = createSignal(-1);
  const [listed, setListed] = createSignal<{
    parent: string;
    names: readonly string[];
  }>();
  const parent = () => splitFolder(text()).parent;
  const ready = () => listed()?.parent === parent();
  const matches = () =>
    ready()
      ? matchFolders(listed()?.names ?? [], splitFolder(text()).partial)
      : [];
  // Whatever is typed gets an answer, if only that nothing matches it.
  const shown = () =>
    props.inline ||
    (open() && ready() && (matches().length > 0 || text() !== ""));

  createEffect(
    () => (props.inline || open() ? parent() : undefined),
    (folder) => {
      if (folder === undefined) return;
      let current = true;
      const apply = (names: readonly string[]) => {
        if (current) setListed({ parent: folder, names });
      };
      props.list(folder).then(apply, () => apply([]));
      return () => {
        current = false;
      };
    },
  );

  const highlight = (index: number) => {
    setActive(index);
    queueMicrotask(() =>
      popup
        ?.querySelector(`#${CSS.escape(`${id}-${index}`)}`)
        ?.scrollIntoView({ block: "nearest" }),
    );
  };
  // The popup stays, to go on into the chosen folder.
  const pick = (name: string) => {
    // Set on the field too, which a save may read before the next update.
    input.value = `${parent()}${name}/`;
    setText(input.value);
    props.onChange?.(input.value);
    setActive(-1);
    setOpen(true);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      const total = matches().length;
      if (!total) return;
      const next = active() + (event.key === "ArrowDown" ? 1 : -1);
      highlight((next + total) % total);
      return;
    }
    if (!shown()) return;
    if (event.key === "Escape" && !props.inline) {
      // Closes the popup only, not the editor around it.
      event.preventDefault();
      setOpen(false);
      return;
    }
    const name = matches()[active()];
    if (name && (event.key === "Enter" || event.key === "Tab")) {
      event.preventDefault();
      pick(name);
    }
  };

  return (
    <div class="relative">
      <Input
        ref={(element) => {
          input = element;
          props.ref(element);
        }}
        // Bound to the text: each attribute change writes the value again.
        value={text()}
        placeholder={props.placeholder ?? "Folder (project root)"}
        aria-label="Folder"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown() ? "true" : "false"}
        aria-controls={shown() ? id : undefined}
        aria-activedescendant={
          shown() && active() >= 0 ? `${id}-${active()}` : undefined
        }
        spellcheck={false}
        autocapitalize="off"
        autocorrect="off"
        autocomplete="off"
        class={props.class}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onInput={(event) => {
          const value = event.currentTarget.value;
          setText(value);
          setOpen(true);
          setActive(splitFolder(value).partial ? 0 : -1);
          props.onChange?.(value);
        }}
        onKeyDown={onKeyDown}
      />
      <Show when={shown()}>
        <div
          ref={(element) => {
            popup = element;
            queueMicrotask(() => element.scrollIntoView({ block: "nearest" }));
          }}
          id={id}
          role="listbox"
          aria-label="Folders"
          class={[
            "overflow-y-auto rounded-lg p-1 ring-1 ring-foreground/10",
            props.inline
              ? // A set height, so the dialog holds still while browsing.
                "mt-2 h-48"
              : "absolute inset-x-0 top-full z-50 mt-1 max-h-48 bg-popover text-popover-foreground shadow-lg",
            // Nothing to pick, so clicks reach the buttons underneath.
            !props.inline && !matches().length && "pointer-events-none",
          ]}
        >
          <Show when={ready() && !matches().length}>
            <p class="px-2 py-1 text-xs text-muted-foreground">
              No matching folders
            </p>
          </Show>
          <For each={matches()}>
            {(name, index) => (
              // biome-ignore lint/a11y/useFocusableInteractive: the field keeps the focus and points at the option.
              <div
                id={`${id}-${index()}`}
                role="option"
                tabindex={-1}
                aria-selected={index() === active() ? "true" : "false"}
                class="flex cursor-default items-center gap-2 rounded-md px-2 py-1 text-xs aria-selected:bg-accent aria-selected:text-accent-foreground"
                onPointerMove={() => setActive(index())}
                // Keeps the focus, and so the popup, in the field.
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => pick(name)}
                onKeyDown={onKeyDown}
              >
                <Icon
                  icon={Folder01Icon}
                  size={13}
                  strokeWidth={1.75}
                  class="size-[13px] shrink-0 text-muted-foreground"
                />
                <span class="truncate">{name}</span>
              </div>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
