import { createSignal, onCleanup } from "solid-js";

type Listing<T> = { key: string; items?: T[]; error?: string };

/** A list read natively, such as devices, kept for the key it was read for. */
export function createListing<T>() {
  const [listed, setListed] = createSignal<Listing<T>>();
  const [busy, setBusy] = createSignal(false);
  const pending = new Set<string>();
  let active = true;
  onCleanup(() => {
    active = false;
  });
  const at = (key?: string) => {
    const current = listed();
    return current && current.key === key ? current : undefined;
  };

  /** `wanted` is the key on screen, which may change while reading. */
  async function load(
    key: string,
    read: () => Promise<T[]>,
    wanted: () => string | undefined,
  ) {
    if (pending.has(key)) return;
    pending.add(key);
    setBusy(true);
    let next: Listing<T>;
    try {
      next = { key, items: await read() };
    } catch (error) {
      next = { key, items: at(key)?.items, error: String(error) };
    }
    pending.delete(key);
    if (!active) return;
    setBusy(pending.size > 0);
    // An unchanged list keeps the open menu's items and focus.
    if (wanted() === key && JSON.stringify(next) !== JSON.stringify(at(key)))
      setListed(next);
  }

  return { at, busy, load };
}
