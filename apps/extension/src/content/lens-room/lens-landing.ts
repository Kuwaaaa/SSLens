import type { Lens } from "@lumen/schema";

const LANDING_TIMEOUT_MS = 15_000;

export function waitForLandingLens(
  lensId: string,
  onOpen: (lens: Lens) => void,
  onTimeout: () => void,
  timeoutMs = LANDING_TIMEOUT_MS,
) {
  let finished = false;
  const timer = setTimeout(() => {
    finished = true;
    onTimeout();
  }, timeoutMs);

  const cancel = () => {
    finished = true;
    clearTimeout(timer);
  };

  return {
    cancel,
    update(lenses: Lens[]) {
      if (finished) return;
      const target = lenses.find((lens) => lens.id === lensId);
      if (!target) return;
      cancel();
      onOpen(target);
    },
  };
}
