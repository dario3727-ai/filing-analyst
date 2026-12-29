import { describe, expect, it, vi } from "vitest";
import { createWelcome, WELCOME_KEY } from "./welcome.ts";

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

  it("opens again when asked, also on a later visit", () => {
    const storage = fakeStorage();
    storage.setItem(WELCOME_KEY, "1");
    const welcome = createWelcome(() => storage);
    expect(welcome.isOpen()).toBe(false);
    welcome.toggle();
    expect(welcome.isOpen()).toBe(true);
    welcome.toggle();
    expect(welcome.isOpen()).toBe(false);
  });

  it("stays away when the browser blocks storage", () => {
    const welcome = createWelcome(() => {
      throw new Error("blocked");
    });
    expect(welcome.isOpen()).toBe(false);
    expect(() => welcome.shown()).not.toThrow();
  });
});
