// Connection to the team's PostgreSQL database (schema: backend/careconnect_schema.sql).
//
// The server code runs in workerd (Cloudflare's runtime), also under `npm run dev`. The `postgres`
// package has a build for workerd (its "workerd" export, src/cf.js) that connects through
// `cloudflare:sockets`. workerd does not let one request use a connection opened by another, so each
// request opens one connection, runs its queries and closes it again: no shared pool here.
import { env } from "cloudflare:workers";
import postgres from "postgres";
import { Validation } from "../service";

export const hasDatabase = () => Boolean(env.DATABASE_URL);

/** Runs `work` with a connection that is closed afterwards. */
export async function withSql<T>(work: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  if (!env.DATABASE_URL) {
    throw new Validation("The database is not configured. Set DATABASE_URL in .env.");
  }
  const sql = postgres(env.DATABASE_URL, { max: 1, connect_timeout: 5 });
  try {
    return await work(sql);
  } finally {
    await sql.end({ timeout: 1 });
  }
}
