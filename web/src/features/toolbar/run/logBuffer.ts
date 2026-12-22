// Laying out more text than this makes the panel sluggish.
const LOG_LIMIT = 1024 * 1024;

/** `chunk` is null when the log was cleared. */
export type LogListener = (chunk: string | null, removed: number) => void;

export function createLogBuffer(limit = LOG_LIMIT) {
  const chunks: string[] = [];
  const listeners = new Set<LogListener>();
  let size = 0;
  let dropped = false;
  const notify = (chunk: string | null, removed: number) => {
    for (const listener of listeners) listener(chunk, removed);
  };
  return {
    chunks: chunks as readonly string[],
    dropped: () => dropped,
    push(text: string) {
      const chunk = text.length > limit ? text.slice(-limit) : text;
      if (chunk.length < text.length) dropped = true;
      chunks.push(chunk);
      size += chunk.length;
      let removed = 0;
      while (size > limit) {
        size -= chunks.shift()?.length ?? 0;
        removed += 1;
        dropped = true;
      }
      notify(chunk, removed);
    },
    clear() {
      chunks.length = 0;
      size = 0;
      dropped = false;
      notify(null, 0);
    },
    subscribe(listener: LogListener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
