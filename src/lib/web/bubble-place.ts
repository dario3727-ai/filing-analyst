/**
 * Where an explanation bubble opens around its "i": above it when there is
 * room on the screen, else below, and moved left when it would stick out of
 * its section. Also below when the title takes two lines (phones), or it would
 * cover the first. Distances in CSS pixels.
 */
export const BUBBLE_WIDTH = 320;
/** The "i" button's width; the line meets its middle. */
export const ICON_WIDTH = 40;
/** How far in from the bubble's left edge its line starts, when nothing pushes it. */
export const LINE_INSET = 33;
/** Room a bubble needs above the "i": its tallest text, its line and a little air. */
export const ROOM_ABOVE = 210;

export interface BubblePlace {
  /** The bubble's left edge, counted from the "i" button's. */
  left: number;
  /** The line's middle, counted from the bubble's left edge. */
  line: number;
  below: boolean;
}

export function placeBubble(icon: { left: number; top: number }, section: { left: number; right: number }, titleTop = icon.top): BubblePlace {
  const middle = icon.left + ICON_WIDTH / 2;
  const edge = Math.max(section.left, Math.min(middle - LINE_INSET, section.right - BUBBLE_WIDTH));
  return { left: edge - icon.left, line: middle - edge, below: icon.top < ROOM_ABOVE || icon.top - titleTop > 10 };
}
