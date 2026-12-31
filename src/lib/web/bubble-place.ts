/**
 * Where an explanation bubble opens around its "i": above it when there is
 * room on the screen, else below, and moved left when it would stick out of
 * its section. Also below when the title takes two lines (phones), or it would
 * cover the first. Positions come measured from the screen, where the page may
 * be drawn larger (globals.css); the answer is in the page's own pixels.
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

export function placeBubble(icon: { left: number; top: number; width: number }, section: { left: number; right: number }, titleTop = icon.top): BubblePlace {
  const scale = icon.width / ICON_WIDTH;
  const middle = icon.left / scale + ICON_WIDTH / 2;
  const edge = Math.max(section.left / scale, Math.min(middle - LINE_INSET, section.right / scale - BUBBLE_WIDTH));
  return { left: edge - icon.left / scale, line: middle - edge, below: icon.top < ROOM_ABOVE * scale || (icon.top - titleTop) / scale > 10 };
}
