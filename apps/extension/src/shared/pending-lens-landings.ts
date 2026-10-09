export interface PendingLensLanding {
  tabId: number;
  lensId: string;
  expiresAt: number;
  origin?: { tabId?: number; url: string; title: string };
}

interface LandingPlatform {
  openTab: (url: string) => Promise<number>;
  load: (tabId: number) => Promise<PendingLensLanding | null>;
  save: (landing: PendingLensLanding) => Promise<void>;
  remove: (tabId: number) => Promise<void>;
}

const PENDING_LANDING_TTL_MS = 60_000;

export function createPendingLensLandingStore(platform: LandingPlatform, now = Date.now) {
  let operation: Promise<unknown> = Promise.resolve();
  function serialize<Result>(run: () => Promise<Result>): Promise<Result> {
    const next = operation.then(run);
    operation = next.catch(() => undefined);
    return next;
  }

  return {
    open(url: string, lensId: string, origin?: PendingLensLanding["origin"]) {
      return serialize(async () => {
        const tabId = await platform.openTab(url);
        await platform.save({ tabId, lensId, expiresAt: now() + PENDING_LANDING_TTL_MS, ...(origin ? { origin } : {}) });
        return tabId;
      });
    },
    take(tabId: number) {
      return serialize(async () => {
        const pending = await platform.load(tabId);
        await platform.remove(tabId);
        return pending?.tabId === tabId && pending.expiresAt > now() ? pending : null;
      });
    },
    discard(tabId: number) {
      return serialize(() => platform.remove(tabId));
    },
  };
}
