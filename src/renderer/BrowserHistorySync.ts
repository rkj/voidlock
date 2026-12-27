/**
 * Mirrors the in-app screen stack into the browser history, one browser entry per
 * screen level, so that browser Back and Forward mean the same as in-app Back.
 * The in-app stack is the model: after every change the browser is brought to
 * match it, and a popstate that this class did not cause is reported as the
 * player asking to go back or forward.
 */

export interface HistorySyncHandlers<T> {
  /** Every screen from the root to the current one. */
  stack(): T[];
  /** URL fragment of a screen, "" for the root screen. */
  hashOf(item: T): string;
  /** The player used browser Back. */
  onBack(levels: number): void;
  /** The player used browser Forward. The saved stack is unverified. */
  onForward(stack: unknown[]): void;
  /** The player typed a different fragment. */
  onManualHash(): void;
}

interface BrowserState {
  voidlock: true;
  depth: number;
  stack: unknown[];
}

const INSTANCE_KEY = "__VOIDLOCK_HISTORY_SYNC__";

function isBrowserState(value: unknown): value is BrowserState {
  if (typeof value !== "object" || value === null) return false;
  if (!("voidlock" in value) || value.voidlock !== true) return false;
  if (!("depth" in value) || typeof value.depth !== "number") return false;
  return "stack" in value && Array.isArray(value.stack);
}

export class BrowserHistorySync<T> {
  /** Position of the browser within our entries. */
  private depth = 0;
  /** Highest entry that still holds a screen the player can go forward to. */
  private max = 0;
  /** True while a traversal started by us has not reported back yet. */
  private traversing = false;
  private readonly popStateListener: (e: PopStateEvent) => void;
  private readonly hashChangeListener: () => void;

  constructor(private readonly handlers: HistorySyncHandlers<T>) {
    const previous: unknown = Reflect.get(window, INSTANCE_KEY);
    if (previous instanceof BrowserHistorySync) previous.destroy();
    Reflect.set(window, INSTANCE_KEY, this);

    this.popStateListener = (e) => this.handlePopState(e.state);
    this.hashChangeListener = () => this.handleHashChange();
    const state: unknown = window.history.state;
    if (isBrowserState(state)) this.depth = this.max = state.depth;
    window.addEventListener("popstate", this.popStateListener);
    window.addEventListener("hashchange", this.hashChangeListener);
  }

  public destroy() {
    window.removeEventListener("popstate", this.popStateListener);
    window.removeEventListener("hashchange", this.hashChangeListener);
  }

  /** The stack saved in the current browser entry, if the entry is ours. */
  public savedStack(): unknown[] | null {
    const state: unknown = window.history.state;
    return isBrowserState(state) ? state.stack : null;
  }

  /** Takes over the current browser entry after a page load. */
  public adopt() {
    const state: unknown = window.history.state;
    if (isBrowserState(state)) {
      this.depth = state.depth;
    } else {
      this.depth = 0;
      this.write("replace", 0, this.handlers.stack().slice(0, 1));
    }
    this.max = this.depth;
    this.traversing = false;
    this.sync();
  }

  /**
   * Records that the model made a new forward step or replaced a screen, so
   * entries beyond the current one no longer lead anywhere.
   */
  public invalidateForward() {
    const top = this.handlers.stack().length - 1;
    this.max = Math.min(this.max, Math.max(0, top - 1));
  }

  /** Brings the browser history in line with the model. */
  public sync() {
    if (this.traversing) return;

    const stack = this.handlers.stack();
    const target = stack.length - 1;

    if (target < this.depth || (target > this.depth && target <= this.max)) {
      this.traversing = true;
      window.history.go(target - this.depth);
      return;
    }

    if (target > this.depth) {
      for (let depth = this.depth + 1; depth <= target; depth++) {
        this.write("push", depth, stack.slice(0, depth + 1));
      }
      this.depth = target;
      this.max = target;
      return;
    }

    this.write("replace", target, stack);
    this.max = Math.max(this.max, target);
  }

  private write(method: "push" | "replace", depth: number, stack: T[]) {
    const state: BrowserState = { voidlock: true, depth, stack };
    const hash = this.handlers.hashOf(stack[stack.length - 1]);
    const base = window.location.pathname + window.location.search;
    const url = hash === "" ? base : `${base}#${hash}`;
    if (method === "push") {
      window.history.pushState(state, "", url);
    } else {
      window.history.replaceState(state, "", url);
    }
  }

  private handlePopState(state: unknown) {
    if (!isBrowserState(state)) return;

    if (this.traversing) {
      this.traversing = false;
      this.depth = state.depth;
      this.sync();
      return;
    }

    const previous = this.depth;
    this.depth = state.depth;

    if (state.depth < previous) {
      this.handlers.onBack(previous - state.depth);
    } else if (state.depth > previous) {
      this.handlers.onForward(state.stack);
    }
    this.sync();
  }

  private handleHashChange() {
    // Entries we wrote carry our state; a typed fragment creates one without.
    if (isBrowserState(window.history.state) || this.traversing) return;

    this.depth += 1;
    this.max = this.depth;
    this.handlers.onManualHash();
    this.sync();
  }
}
