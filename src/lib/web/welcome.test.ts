import { describe, expect, it, vi } from "vitest";
import { createWelcome } from "./welcome.ts";

function fakeStorage() {
  const items = new Map<string, string>();
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) };
}

describe("createWelcome", () => {
  it("opens on the first visit only", () => {
    const storage = fakeStorage();
    const first = createWelcome(() => storage);
    expect(first.isOpen()).toBe(true);
    first.shown();
    expect(first.isOpen()).toBe(true); // still on screen until the reader closes it
    expect(createWelcome(() => storage).isOpen()).toBe(false); // the next visit
  });

  it("closes, stays closed, and says so once", () => {
    const welcome = createWelcome(fakeStorage);
    const listener = vi.fn();
    welcome.subscribe(listener);
    welcome.close();
    welcome.close();
    expect(welcome.isOpen()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("stays away when the browser blocks storage", () => {
    const welcome = createWelcome(() => {
      throw new Error("blocked");
    });
    expect(welcome.isOpen()).toBe(false);
    expect(() => welcome.shown()).not.toThrow();
  });
});
