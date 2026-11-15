import type { Database } from "bun:sqlite";

export const ERROR_WINDOW_MS = 5 * 60_000;
const SLOW_REQUEST_MS = 500;

/** Buckets bound memory even during an error storm. No request URLs or tokens are stored. */
export function createRequestDiagnostics(
  now = Date.now,
  warn: (line: string) => void = console.warn,
) {
  const errors = new Map<number, number>();
  function recentErrorCount(): number {
    const cutoff = Math.floor((now() - ERROR_WINDOW_MS) / 1000);
    let count = 0;
    for (const [second, value] of errors) {
      if (second <= cutoff) errors.delete(second);
      else count += value;
    }
    return count;
  }
  function recordError() {
    recentErrorCount();
    const second = Math.floor(now() / 1000);
    errors.set(second, (errors.get(second) ?? 0) + 1);
  }
  return {
    recentErrorCount,
    recordError,
    async observe(req: Request, handler: () => Response | undefined | Promise<Response | undefined>) {
      const started = now();
      let status = 500;
      try {
        const response = await handler();
        status = response?.status ?? 101;
        if (status >= 500) recordError();
        return response;
      } catch (error) {
        recordError();
        throw error;
      } finally {
        const elapsedMs = now() - started;
        if (elapsedMs >= SLOW_REQUEST_MS) {
          // URL pathname excludes query tokens; collapse dynamic paths to avoid logging user content.
          const path = new URL(req.url).pathname;
          const route = path.startsWith("/api/lenses/") ? "/api/lenses/:id"
            : path.startsWith("/api/admin/") ? "/api/admin/*"
            : ["/api/health", "/api/room", "/api/lenses", "/api/redeem", "/api/status", "/api/reactions", "/api/reports", "/ws", "/", "/admin", "/privacy"].includes(path) ? path : "other";
          warn(JSON.stringify({ event: "slow_request", method: req.method, route, status, elapsedMs }));
        }
      }
    },
  };
}

/** Commit to main, so a TEMP-writable/read-only-main database cannot report healthy. */
export function probeDatabaseWrite(db: Database): boolean {
  try {
    db.exec("CREATE TABLE IF NOT EXISTS main.lumen_healthcheck (id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL)");
    db.transaction(() => {
      db.exec("INSERT INTO main.lumen_healthcheck (id, revision) VALUES (1, 1) ON CONFLICT(id) DO UPDATE SET revision = revision + 1");
    })();
    return true;
  } catch {
    return false;
  }
}
