// Resets the ONLINE demo database (Neon) to the demo data of backend/careconnect_schema.sql.
// Run in web/:  npm run reset:online
//
// It deletes everything in that database (also new accounts and logins), loads the schema with its
// test data and moves the visits that need a volunteer to the end of January 2027. All of it is one
// transaction: if something fails, the old data stays.
// The address comes from DATABASE_URL_DIRECT in the git-ignored web/.env.online. Only Neon
// addresses are accepted, so the local Docker database cannot be deleted by mistake.
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import postgres from "postgres";

const LAST_DAY = "2027-01-31"; // the last open visit is on this day, the others on the days before

export async function reset(sql) {
  const schema = readFileSync(new URL("../../backend/careconnect_schema.sql", import.meta.url), "utf8");
  await sql.begin(async (tx) => {
    await tx`DROP SCHEMA public CASCADE`;
    await tx`CREATE SCHEMA public`;
    await tx.unsafe(schema.replace(/^\uFEFF/, "")).simple();
    // One visit per day, in the same order and at the same time of day (Vienna) as before.
    await tx`
      WITH open_visits AS (
        SELECT id, (starts_at AT TIME ZONE 'Europe/Vienna')::time AS at,
               row_number() OVER (ORDER BY starts_at DESC, id DESC)::int - 1 AS days_before
        FROM visit_requests WHERE status IN ('open', 'rescheduled'))
      UPDATE visit_requests r
      SET starts_at = (${LAST_DAY}::date - o.days_before + o.at) AT TIME ZONE 'Europe/Vienna'
      FROM open_visits o WHERE o.id = r.id`;
  });
  const [{ version }] = await sql`SELECT extversion AS version FROM pg_extension WHERE extname = 'vector'`;
  const [count] = await sql`
    SELECT (SELECT count(*)::int FROM users) AS users, (SELECT count(*)::int FROM visit_requests) AS visits`;
  const open = await sql`
    SELECT title, status, to_char(starts_at AT TIME ZONE 'Europe/Vienna', 'YYYY-MM-DD HH24:MI') AS start
    FROM visit_requests WHERE status IN ('open', 'rescheduled') ORDER BY starts_at`;
  console.log(`Done: ${count.users} users, ${count.visits} visits, vector extension ${version}.`);
  console.log("Visits that need a volunteer:");
  for (const v of open) console.log(`  ${v.start}  ${v.title} (${v.status})`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const file = new URL("../.env.online", import.meta.url);
  if (existsSync(file)) process.loadEnvFile(file);
  let host = "";
  try {
    host = new URL(process.env.DATABASE_URL_DIRECT).hostname;
  } catch {}
  if (!host.endsWith(".neon.tech") || host.includes("-pooler")) {
    console.error("Set DATABASE_URL_DIRECT in web/.env.online to Neon's address with connection pooling OFF.");
    process.exit(1);
  }
  console.log(`Resetting the online demo database on ${host} ...`);
  const sql = postgres(process.env.DATABASE_URL_DIRECT, { max: 1, onnotice: () => {} });
  try {
    await reset(sql);
  } catch (e) {
    console.error("Nothing was changed:", e.message);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}
