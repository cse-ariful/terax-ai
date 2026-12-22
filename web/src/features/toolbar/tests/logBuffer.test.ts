import { createLogBuffer } from "@/features/toolbar/ios/logBuffer";
import { expect, test } from "vitest";

test("keeps the newest output and reports what it removed", () => {
  const log = createLogBuffer(6);
  const seen: [string | null, number][] = [];
  log.subscribe((chunk, removed) => seen.push([chunk, removed]));

  log.push("abc");
  log.push("def");
  expect(log.dropped()).toBe(false);
  log.push("gh");
  log.push("0123456789");

  expect(log.chunks).toEqual(["456789"]);
  expect(log.dropped()).toBe(true);
  expect(seen.slice(2)).toEqual([
    ["gh", 1],
    ["456789", 2],
  ]);

  log.clear();
  expect([log.chunks.length, log.dropped()]).toEqual([0, false]);
  expect(seen.at(-1)).toEqual([null, 0]);
});
