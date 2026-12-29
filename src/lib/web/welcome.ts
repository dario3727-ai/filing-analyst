/**
 * Whether the welcome bubble is open: by itself only the first time this
 * browser opens the home page, later when asked for (decisions 2026-12-29). Showing it is what counts as seen, so
 * a reload doesn't bring it back. The browser's storage is passed in.
 */
export const WELCOME_KEY = "filer:welcomed";

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

export interface Welcome {
  /** True while the bubble should be on screen. */
  isOpen(): boolean;
  /** The bubble is on screen: remember it for the next visits. */
  shown(): void;
  close(): void;
  /** The "i" icon: opens the bubble again, or closes it. */
  toggle(): void;
  subscribe(listener: () => void): () => void;
}

export function createWelcome(storage: () => Storage): Welcome {
  const listeners = new Set<() => void>();
  // Read once: marking it as seen must not close the bubble that is open now.
  let open: boolean | undefined;
  const set = (next: boolean) => {
    if (open === next) return;
    open = next;
    for (const listener of listeners) listener();
  };
  return {
    isOpen() {
      if (open === undefined) {
        try {
          open = storage().getItem(WELCOME_KEY) === null;
        } catch {
          open = false; // storage is blocked: better never than on every visit
        }
      }
      return open;
    },
    shown() {
      try {
        storage().setItem(WELCOME_KEY, "1");
      } catch {
        // Not remembered; the bubble still works for this visit.
      }
    },
    close: () => set(false),
    toggle: () => set(!open),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
