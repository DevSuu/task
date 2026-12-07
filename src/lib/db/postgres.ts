import { Pool, type QueryResultRow, types } from "pg";

// Force node-postgres to parse TIMESTAMP WITHOUT TIME ZONE (OID 1114) as UTC Date objects
types.setTypeParser(1114, (val) => {
  if (!val) return val;
  const match = val.match(/^(\d{1,})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?/);
  if (!match) {
    const d = new Date(val + "Z");
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10) - 1;
  const day = parseInt(match[3], 10);
  const hour = parseInt(match[4], 10);
  const minute = parseInt(match[5], 10);
  const second = parseInt(match[6], 10);
  const ms = match[7] ? parseInt(match[7].padEnd(3, "0").slice(0, 3), 10) : 0;

  const date = new Date(0);
  date.setUTCFullYear(year);
  date.setUTCMonth(month);
  date.setUTCDate(day);
  date.setUTCHours(hour);
  date.setUTCMinutes(minute);
  date.setUTCSeconds(second);
  date.setUTCMilliseconds(ms);
  return date;
});

export function toSqlTimestamp(dateInput: Date | string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid date value: " + dateInput);
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = date.getUTCFullYear();
  const mm = pad(date.getUTCMonth() + 1);
  const dd = pad(date.getUTCDate());
  const hh = pad(date.getUTCHours());
  const min = pad(date.getUTCMinutes());
  const ss = pad(date.getUTCSeconds());
  const ms = String(date.getUTCMilliseconds()).padStart(3, '0').slice(0, 3);
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}.${ms}`;
}

const globalForPg = globalThis as unknown as { pgPool?: Pool };

export function isPostgresConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

export function getPostgresPool() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for PostgreSQL mode.");
  }

  globalForPg.pgPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
  });

  return globalForPg.pgPool;
}

export async function dbQuery<T extends QueryResultRow>(sql: string, params: unknown[] = []) {
  return getPostgresPool().query<T>(sql, params);
}

export async function dbTransaction<T>(callback: (query: typeof dbQuery) => Promise<T>) {
  const client = await getPostgresPool().connect();

  try {
    await client.query("begin");
    const query = <R extends QueryResultRow>(sql: string, params: unknown[] = []) => client.query<R>(sql, params);
    const result = await callback(query);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
