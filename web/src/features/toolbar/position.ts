/** Measured from the top right, so the bar stays by that edge on resize. */
export type Position = { top: number; right: number };

/** How far the bar can travel inside the area it floats over. */
export type Room = { x: number; y: number };

export const DEFAULT_POSITION: Position = { top: 8, right: 8 };

const within = (value: number, max: number) =>
  Math.min(Math.max(value, 0), Math.max(max, 0));

export function clampPosition(position: Position, room?: Room): Position {
  if (!room) return position;
  return {
    top: within(position.top, room.y),
    right: within(position.right, room.x),
  };
}

export function parsePosition(stored: string | null): Position {
  try {
    const { top, right } = JSON.parse(stored ?? "") as Partial<Position>;
    if (Number.isFinite(top) && Number.isFinite(right))
      return { top: top as number, right: right as number };
  } catch {
    /* nothing stored yet */
  }
  return DEFAULT_POSITION;
}
