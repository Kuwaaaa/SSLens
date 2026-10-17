import type { Lens } from "@lumen/schema";

export function mergeReferenceLenses(room: Lens[], external: Lens[]): Lens[] {
  const current = new Map(external.map(lens => [lens.id, lens]));
  for (const lens of room) current.set(lens.id, lens);
  return [...current.values()];
}
interface LookupState { external: Lens[]; unavailable: ReadonlySet<string>; status: string | null }
/** Each room/token generation owns its own instance and request map. */
export class ReferenceLookup {
  private requests = new Map<string, Promise<Lens | null>>();
  private listeners = new Set<() => void>();
  private manualRequest = 0;
  private state: LookupState = { external: [], unavailable: new Set(), status: null };
  constructor(private fetch: (id: string) => Promise<Lens | null>) {}
  snapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private update(patch: Partial<LookupState>) { this.state = { ...this.state, ...patch }; for (const listener of this.listeners) listener(); }
  lookup(id: string): Promise<Lens | null> {
    const pending = this.requests.get(id);
    if (pending) return pending;
    const request = Promise.resolve().then(() => this.fetch(id)).then(lens => {
      if (lens) {
        const unavailable = new Set(this.state.unavailable); unavailable.delete(id);
        this.update({ external: [...this.state.external.filter(item => item.id !== id), lens], unavailable });
      } else this.update({ unavailable: new Set(this.state.unavailable).add(id) });
      return lens;
    }).catch(error => {
      if (/\b40[34]\b|forbidden|not found/i.test(String(error))) {
        this.update({ unavailable: new Set(this.state.unavailable).add(id) });
        return null;
      }
      throw error; // Network and rate-limit failures remain retryable.
    }).finally(() => { if (this.requests.get(id) === request) this.requests.delete(id); });
    this.requests.set(id, request);
    return request;
  }
  clearStatus() { this.manualRequest++; this.update({ status: null }); }
  async resolve(id: string): Promise<Lens | null> {
    const request = ++this.manualRequest;
    this.update({ status: "Loading referenced Lens..." });
    try {
      const lens = await this.lookup(id);
      if (request === this.manualRequest) this.update({ status: null });
      return lens;
    } catch (error) {
      if (request === this.manualRequest) this.update({ status: /429/.test(String(error)) ? "Too many lookups; try again shortly." : "Could not load the referenced Lens." });
      return null;
    }
  }
}
