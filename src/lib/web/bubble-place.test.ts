import { describe, expect, it } from "vitest";
import { placeBubble } from "./bubble-place.ts";

describe("placeBubble", () => {
  it("opens above the icon, its line near the bubble's left end", () => {
    expect(placeBubble({ left: 400, top: 500, width: 40 }, { left: 200, right: 968 })).toEqual({ left: -13, line: 33, below: false });
  });

  it("opens below when the icon is near the top of the screen", () => {
    expect(placeBubble({ left: 400, top: 80, width: 40 }, { left: 200, right: 968 }).below).toBe(true);
  });

  it("opens below a title on two lines, so it doesn't cover the first", () => {
    const section = { left: 16, right: 374 };
    expect(placeBubble({ left: 85, top: 500, width: 40 }, section, 478).below).toBe(true);
    // On one line the button starts a little above the title.
    expect(placeBubble({ left: 85, top: 500, width: 40 }, section, 506).below).toBe(false);
  });

  it("stays inside a phone's section, the line still on the icon", () => {
    // Bubble from 54 to 374; the icon's middle is at 320.
    expect(placeBubble({ left: 300, top: 500, width: 40 }, { left: 16, right: 374 })).toEqual({ left: -246, line: 266, below: false });
  });

  it("never starts left of the section", () => {
    expect(placeBubble({ left: 18, top: 500, width: 40 }, { left: 16, right: 374 })).toEqual({ left: -2, line: 22, below: false });
  });

  it("opens in the same place when the page is drawn 20% larger", () => {
    // Everything measured from the screen is 1.2 times as far and as wide.
    expect(placeBubble({ left: 480, top: 600, width: 48 }, { left: 240, right: 1161.6 })).toEqual({ left: -13, line: 33, below: false });
    expect(placeBubble({ left: 480, top: 240, width: 48 }, { left: 240, right: 1161.6 }).below).toBe(true);
  });
});
