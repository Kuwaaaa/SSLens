import { db } from "./db.ts";
import { ulid } from "./ulid.ts";

// Call inside the same transaction as the audited mutation.
export function recordOperatorAction(operatorId: string, action: string, targetId: string, note: string | null, details: object): void {
  db.query(`INSERT INTO operator_audit (id, operator_id, action, target_id, note, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(ulid(), operatorId, action, targetId, note, JSON.stringify(details), Date.now());
}

export function listOperatorActions(limit: number) {
  return db.query<{ id: string; operatorId: string; operatorHandle: string | null; action: string; targetId: string; note: string | null; details: string; createdAt: number }, [number]>(`
    SELECT a.id, a.operator_id AS operatorId, u.handle AS operatorHandle, a.action,
      a.target_id AS targetId, a.note, a.details, a.created_at AS createdAt
    FROM operator_audit a LEFT JOIN users u ON u.id = a.operator_id
    ORDER BY a.created_at DESC, a.rowid DESC LIMIT ?
  `).all(limit).map(row => ({ ...row, details: JSON.parse(row.details) }));
}

