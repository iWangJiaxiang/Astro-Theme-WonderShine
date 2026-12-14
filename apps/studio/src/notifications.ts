/** Subscribers to an external resource read its current state after a change.
 * Nested session commits publish together, after synchronous invalidation. */
export class Notifications {
  private listeners = new Set<() => void>();
  private depth = 0;
  private pending = false;
  private revision = 0;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  version = () => this.revision;

  transaction = <T>(action: () => T): T => {
    this.depth++;
    try {
      return action();
    } finally {
      if (--this.depth === 0 && this.pending) this.publish();
    }
  };

  publish() {
    if (this.depth) {
      this.pending = true;
      return;
    }
    this.pending = false;
    this.revision++;
    for (const listener of [...this.listeners]) listener();
  }
}
