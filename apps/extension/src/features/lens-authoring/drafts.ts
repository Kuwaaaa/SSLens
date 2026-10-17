import { emptyComposer, type ComposerSnapshot } from "./model";

export interface DraftStorage {
  get(key: string): Promise<Record<string, unknown>>;
  set(values: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
}
/** One queue per storage key, including reads: fast reopen waits for the previous flush. */
export class DraftRepository {
  private tails = new Map<string, Promise<unknown>>();
  private nextGeneration = 0;
  private completedGenerations = new Map<string, number>();
  private editedGenerations = new Map<string, number>();
  private publishing = new Map<string, Set<Promise<void>>>();
  generation() { return ++this.nextGeneration; }
  edit(key: string, generation: number) {
    if (generation < (this.editedGenerations.get(key) ?? 0)) return false;
    this.editedGenerations.set(key, generation);
    return true;
  }
  trackPublish(key: string): () => void {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    const requests = this.publishing.get(key) ?? new Set<Promise<void>>();
    requests.add(pending); this.publishing.set(key, requests);
    return () => { requests.delete(pending); if (!requests.size) this.publishing.delete(key); finish(); };
  }
  constructor(private storage: DraftStorage) {}
  private enqueue<T>(key: string, operation: () => Promise<T>): Promise<T> {
    const result = (this.tails.get(key) ?? Promise.resolve()).catch(() => {}).then(operation);
    this.tails.set(key, result);
    void result.finally(() => { if (this.tails.get(key) === result) this.tails.delete(key); }).catch(() => {});
    return result;
  }
  completed(key: string, generation: number) {
    this.completedGenerations.set(key, Math.max(generation, this.completedGenerations.get(key) ?? 0));
  }
  private readStored(key: string) {
    return this.enqueue(key, async () => {
      // A local deletion failure must not offer an already-published draft again.
      const completed = this.completedGenerations.get(key);
      if (completed !== undefined && (this.editedGenerations.get(key) ?? 0) <= completed) return {};
      return this.storage.get(key);
    });
  }
  read(key: string) {
    const pending = [...(this.publishing.get(key) ?? [])];
    return pending.length ? Promise.all(pending).then(() => this.readStored(key))
      : this.readStored(key);
  }
  write(key: string, snapshot: ComposerSnapshot, generation: number) {
    if (generation < (this.editedGenerations.get(key) ?? 0)) return Promise.resolve();
    return this.enqueue(key, () => this.storage.set({ [key]: { ...snapshot, at: Date.now() } }));
  }
  remove(key: string, generation: number) {
    if (generation < (this.editedGenerations.get(key) ?? 0)) return Promise.resolve();
    return this.enqueue(key, () => this.storage.remove(key));
  }
}

/** Owns one editing generation. A terminal session can never save again. */
export class DraftSession {
  snapshot = emptyComposer();
  dirty = false;
  terminal = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private generation: number;
  constructor(readonly key: string, private repository: DraftRepository) { this.generation = repository.generation(); }
  trackPublish() { return this.repository.trackPublish(this.key); }
  async restore(): Promise<ComposerSnapshot | null> {
    const stored = await this.repository.read(this.key);
    const value = stored[this.key] as Partial<ComposerSnapshot> & { at?: number } | undefined;
    if (this.dirty || this.terminal || !value || typeof value.body !== "string" ||
      typeof value.at !== "number" || value.at < Date.now() - 30 * 24 * 60 * 60 * 1000) return null;
    this.snapshot = { body: value.body, anonymous: value.anonymous === true };
    return this.snapshot;
  }
  edit(snapshot: ComposerSnapshot, onError: (error: unknown) => void = () => {}, onSaved: () => void = () => {}) {
    if (this.terminal || !this.repository.edit(this.key, this.generation)) return;
    this.snapshot = { ...snapshot };
    this.dirty = true;
    this.cancelTimer();
    this.timer = setTimeout(() => { void this.flush().then(onSaved, onError); }, 450);
  }
  private cancelTimer() { clearTimeout(this.timer); this.timer = undefined; }
  flush(): Promise<void> {
    this.cancelTimer();
    if (this.terminal || !this.dirty) return Promise.resolve();
    return this.repository.write(this.key, { ...this.snapshot }, this.generation);
  }
  async complete(): Promise<void> {
    this.repository.completed(this.key, this.generation);
    await this.clear();
  }
  async clear(): Promise<void> {
    this.cancelTimer();
    this.terminal = true;
    await this.repository.remove(this.key, this.generation);
  }
}

let browserRepository: DraftRepository | undefined;
export function composerDraftRepository(): DraftRepository {
  return browserRepository ??= new DraftRepository(chrome.storage.local);
}
