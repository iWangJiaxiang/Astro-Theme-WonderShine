// Leases prevent refresh/expiry cleanup from removing files still being read.
interface Checkout<T> {
  key: object;
  promise: Promise<T>;
  expires: number;
  checkAfter: number;
  checking?: Promise<boolean>;
  readers: number;
  retired: boolean;
  disposed: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

export class MediaCheckout<T> {
  private current?: Checkout<T>;

  constructor(
    private create: () => Promise<T>,
    private dispose: (value: T) => Promise<void>,
    private ttl = 60_000,
    private validation?: { interval: number; isCurrent(value: T): Promise<boolean> },
  ) {}

  // Only a live, validated checkout may supply a key for derived read results.
  readKey(revalidate = false): Promise<object> {
    // Opening an editable document needs the current branch. Keep a pending clone
    // or shared ref check, and retain the checkout if its head is unchanged.
    if (revalidate && this.current && Number.isFinite(this.current.checkAfter)) {
      this.current.checkAfter = 0;
    }
    return this.use(async (_value, key) => key);
  }

  private open(): Checkout<T> {
    const entry: Checkout<T> = {
      key: {}, promise: this.create(), expires: Infinity, checkAfter: Infinity,
      readers: 0, retired: false, disposed: false,
    };
    this.current = entry;
    // A slow clone must not expire while callers are still waiting for it.
    void entry.promise.then(() => {
      if (entry.retired) return;
      entry.expires = Date.now() + this.ttl;
      if (this.validation) entry.checkAfter = Date.now() + this.validation.interval;
      entry.timer = setTimeout(() => this.retire(entry), this.ttl);
      entry.timer.unref?.();
    }, () => this.retire(entry));
    return entry;
  }

  async use<R>(operation: (value: T, key: object) => Promise<R>, refresh = false): Promise<R> {
    if (this.current && (refresh || this.current.expires <= Date.now())) this.retire(this.current);
    const entry = this.current ?? this.open();
    entry.readers++;
    try {
      const value = await entry.promise;
      const validation = this.validation;
      if (validation && entry.checkAfter <= Date.now()) {
        entry.checking ??= validation.isCurrent(value).then(current => {
          if (current) entry.checkAfter = Date.now() + validation.interval;
          else this.retire(entry);
          entry.checking = undefined;
          return current;
        });
        if (!await entry.checking || entry.retired) return this.use(operation);
      }
      return await operation(value, entry.key);
    } catch (error) {
      this.retire(entry);
      throw error;
    } finally {
      entry.readers--;
      this.clean(entry);
    }
  }

  clear() {
    if (this.current) this.retire(this.current);
  }

  private retire(entry: Checkout<T>) {
    if (this.current === entry) this.current = undefined;
    entry.retired = true;
    clearTimeout(entry.timer);
    this.clean(entry);
  }

  private clean(entry: Checkout<T>) {
    if (!entry.retired || entry.readers || entry.disposed) return;
    entry.disposed = true;
    void entry.promise.then(value => this.dispose(value)).catch(() => { /* Failed clones clean themselves up. */ });
  }
}
