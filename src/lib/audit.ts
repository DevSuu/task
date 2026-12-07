import { dbQuery, isPostgresConfigured } from "./db/postgres";
import type { Profile } from "./types";

let isAuditLogsTableVerified = false;

async function ensureAuditLogsTable() {
  if (isAuditLogsTableVerified) return;
  try {
    await dbQuery(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id SERIAL PRIMARY KEY,
        actor_user_id VARCHAR(255),
        action VARCHAR(255) NOT NULL,
        target_type VARCHAR(255) NOT NULL,
        target_id VARCHAR(255),
        before_value TEXT,
        after_value TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )
    `);
    isAuditLogsTableVerified = true;
  } catch (error) {
    console.error("Failed to verify/create audit_logs table:", error);
  }
}

export async function writeAuditLog(input: {
  actor?: Profile | null;
  action: string;
  targetType: string;
  targetId?: string;
  before?: unknown;
  after?: unknown;
}) {
  if (!isPostgresConfigured()) {
    return;
  }

  try {
    await ensureAuditLogsTable();
    await dbQuery(
      "insert into audit_logs (actor_user_id, action, target_type, target_id, before_value, after_value) values ($1, $2, $3, $4, $5, $6)",
      [
        input.actor?.id ?? null,
        input.action,
        input.targetType,
        input.targetId ?? null,
        input.before ? JSON.stringify(input.before) : null,
        input.after ? JSON.stringify(input.after) : null,
      ],
    );
  } catch (error) {
    // Fail silently to prevent audit logging issues from breaking critical business flows
    console.error("Audit log write failed:", error);
  }
}
