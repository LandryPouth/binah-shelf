/** A block of the home, in px from the top of the page. */
export type Block = { top: number; bottom: number };

/** A block this little taller than the screen counts as whole. */
const SLACK = 24;

/** The block at this height of the page. */
export function blockAt(blocks: Block[], y: number): number {
  const next = blocks.findIndex(({ top }) => top > y);
  return Math.max(0, (next === -1 ? blocks.length : next) - 1);
}

/**
 * Where one gesture leads from `y`, on a screen `screen` px tall. `null`: nowhere for us, the browser scrolls: inside
 * a block taller than the screen, or past either end.
 */
export function nextStop(blocks: Block[], y: number, screen: number, direction: 1 | -1): number | null {
  const index = blockAt(blocks, y + 2);
  const block = blocks[index];
  if (!block) return null;
  const tall = block.bottom - block.top > screen + SLACK;
  if (direction === 1) {
    if (tall && block.bottom > y + screen + SLACK) return null;
    return blocks[index + 1]?.top ?? null;
  }
  if (y > block.top + 2) return tall ? null : block.top;
  const before = blocks[index - 1];
  if (!before) return null;
  return before.bottom - before.top > screen + SLACK ? before.bottom - screen : before.top;
}

/** The place at `share` (0 to 1) of a glide: a quick start, a long rest. */
export const glideAt = (from: number, to: number, share: number): number => from + (to - from) * (share < 0.5 ? 4 * share ** 3 : 1 - (2 - 2 * share) ** 3 / 2);
