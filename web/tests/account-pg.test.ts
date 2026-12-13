// Tests for deleting an account (lib/pg/account.ts), for every role.
// They need the local database (backend/docker-compose.yml) and DATABASE_URL in .env.
// Every test runs inside a transaction that is rolled back.
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import postgres from "postgres";
import { type Sql } from "../lib/pg/common";
import { volunteerAction } from "../lib/pg/volunteer";
import { relativeAction } from "../lib/pg/relative";
import { managerAction } from "../lib/pg/manager";
import { sessionUser, startSession } from "../lib/pg/session";

if (!process.env.DATABASE_URL) {
  try {
    process.loadEnvFile(".env");
  } catch {
    // no .env file: the database tests are skipped
  }
}
const url = process.env.DATABASE_URL;
const db = url ? postgres(url, { max: 1, onnotice: () => {} }) : undefined;
after(() => db?.end({ timeout: 1 }));

class Rollback extends Error {}
async function inRollback(work: (sql: Sql) => Promise<void>) {
  try {
    await db!.begin(async (tx) => {
      await work(tx);
      throw new Rollback();
    });
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
}

const PASSWORD = { password: "careconnect123" };
const count = async (sql: Sql, query: postgres.PendingQuery<postgres.Row[]>) =>
  ((await query) as unknown as { n: number }[])[0].n;
const userId = async (sql: Sql, email: string) =>
  (await sql<{ id: number }[]>`SELECT id::int AS id FROM users WHERE email = ${email}`)[0].id;

/** A new person in `city` (optionally linked to a relative) with no visits yet. */
async function person(sql: Sql, city: string, relative?: number) {
  const [{ id }] = await sql<{ id: number }[]>`
    INSERT INTO care_recipients (full_name, birth_year, city_id, emergency_name, emergency_phone)
    SELECT 'Test Person', 1940, id, 'Contact', '+43 1 234' FROM cities WHERE name = ${city}
    RETURNING id::int AS id`;
  if (relative)
    await sql`INSERT INTO care_recipient_relatives (care_recipient_id, relative_id, relationship)
              VALUES (${id}, ${relative}, 'daughter')`;
  return id;
}
/** One request for `recipient`, `days` from now. */
async function request(sql: Sql, recipient: number, days: number, status: string, volunteer?: number) {
  const [{ id }] = await sql<{ id: number }[]>`
    INSERT INTO visit_requests (care_recipient_id, title, activity_id, starts_at, duration_minutes,
                                meeting_address, status, volunteer_id)
    SELECT ${recipient}, 'Account test visit', a.id, now() + make_interval(days => ${days}), 60,
           'Teststrasse 1', ${status}, ${volunteer ?? null}
    FROM activities a WHERE a.name = 'Music'
    RETURNING id::int AS id`;
  return id;
}
/** A new relative account (the same password as the seed users). */
async function relative(sql: Sql, email: string) {
  const [{ id }] = await sql<{ id: number }[]>`
    WITH u AS (
      INSERT INTO users (role, full_name, email, phone, password_hash, consent_at, account_status)
      SELECT 'relative', 'Test Relative', ${email}, '+43 1', password_hash, now(), 'approved'
      FROM users WHERE email = 'claudia.schwarz@example.com'
      RETURNING id)
    INSERT INTO relatives (user_id) SELECT id FROM u RETURNING user_id::int AS id`;
  return id;
}

describe("delete account", { skip: !db && "DATABASE_URL is not set" }, () => {
  test("volunteer: wrong password changes nothing; upcoming visits reopen, the past stays without the name", async () => {
    await inRollback(async (sql) => {
      const jonas = await userId(sql, "jonas.bauer@example.com");
      const p = await person(sql, "Linz");
      const future = await request(sql, p, 300, "confirmed", jonas);
      const past = await request(sql, p, -30, "completed", jonas);
      await sql`INSERT INTO visit_reports (visit_request_id, impression, duration_result, notes)
                VALUES (${past}, 'positive', 'as_planned', 'Nice afternoon')`;
      const offered = await request(sql, p, 301, "open");
      await sql`INSERT INTO visit_suggestions (volunteer_id, visit_request_id) VALUES (${jonas}, ${offered})`;
      const token = await startSession(sql, jonas);

      await assert.rejects(volunteerAction(sql, jonas, "delete", { password: "wrong-password" }), /incorrect/);
      assert.equal(await sessionUser(sql, token), jonas);

      await volunteerAction(sql, jonas, "delete", PASSWORD);
      assert.equal(await count(sql, sql`SELECT count(*)::int AS n FROM users WHERE id = ${jonas}`), 0);
      const [f] = await sql`SELECT status, volunteer_id FROM visit_requests WHERE id = ${future}`;
      assert.deepEqual({ ...f }, { status: "open", volunteer_id: null });
      const [old] = await sql`SELECT status, volunteer_id FROM visit_requests WHERE id = ${past}`;
      assert.deepEqual({ ...old }, { status: "completed", volunteer_id: null });
      assert.equal(await count(sql, sql`SELECT count(*)::int AS n FROM visit_reports WHERE visit_request_id = ${past}`), 1);
      assert.equal(await count(sql, sql`SELECT count(*)::int AS n FROM visit_suggestions WHERE volunteer_id = ${jonas}`), 0);
      assert.equal(await sessionUser(sql, token), undefined);
      assert.equal(await count(sql, sql`SELECT count(*)::int AS n FROM sessions WHERE user_id = ${jonas}`), 0);
    });
  });

  test("relative: own people are deleted with their visits; a shared person stays", async () => {
    await inRollback(async (sql) => {
      const a = await relative(sql, "delete.a@example.com");
      const b = await relative(sql, "delete.b@example.com");
      const own = await person(sql, "Linz", a);
      const shared = await person(sql, "Linz", a);
      await sql`INSERT INTO care_recipient_relatives (care_recipient_id, relative_id, relationship)
                VALUES (${shared}, ${b}, 'son')`;
      const ownVisit = await request(sql, own, 5, "open");
      const sharedVisit = await request(sql, shared, 6, "open");
      await sql`UPDATE visit_requests SET created_by = ${a} WHERE id IN (${ownVisit}, ${sharedVisit})`;
      const token = await startSession(sql, a);

      await assert.rejects(relativeAction(sql, a, "delete", { password: "" }), /incorrect/);
      await relativeAction(sql, a, "delete", PASSWORD);

      assert.equal(await count(sql, sql`SELECT count(*)::int AS n FROM care_recipients WHERE id = ${own}`), 0);
      assert.equal(await count(sql, sql`SELECT count(*)::int AS n FROM visit_requests WHERE id = ${ownVisit}`), 0);
      assert.equal(await count(sql, sql`SELECT count(*)::int AS n FROM care_recipients WHERE id = ${shared}`), 1);
      const [s] = await sql`SELECT created_by FROM visit_requests WHERE id = ${sharedVisit}`;
      assert.equal(s.created_by, null);
      assert.deepEqual(
        (await sql`SELECT relative_id::int AS r FROM care_recipient_relatives WHERE care_recipient_id = ${shared}`).map((x) => x.r),
        [b],
      );
      assert.equal(await sessionUser(sql, token), undefined);
      assert.equal(await count(sql, sql`SELECT count(*)::int AS n FROM users WHERE id = ${a}`), 0);
    });
  });

  test("manager: the last manager of a city or the last approver is refused; others can leave", async () => {
    await inRollback(async (sql) => {
      const katrin = await userId(sql, "katrin.lehner@example.com"); // Linz and Graz
      const sabine = await userId(sql, "sabine.mayrhofer@example.com"); // Vienna, can approve
      const julia = await userId(sql, "julia.berger@example.com"); // pending, no city

      await assert.rejects(managerAction(sql, katrin, "delete", PASSWORD), /last manager for Graz/);
      await assert.rejects(managerAction(sql, sabine, "delete", PASSWORD), /last manager for Vienna/);

      // Julia gets Vienna: now Sabine is only the last manager who can approve managers
      await sql`UPDATE users SET account_status = 'approved' WHERE id = ${julia}`;
      await sql`INSERT INTO manager_cities (manager_id, city_id)
                SELECT ${julia}, id FROM cities WHERE name IN ('Vienna', 'Linz', 'Graz')`;
      await assert.rejects(managerAction(sql, sabine, "delete", PASSWORD), /approve new managers/);

      // Julia also covers Linz and Graz, so Katrin can leave; her volunteers stay without a leader
      const jonas = await userId(sql, "jonas.bauer@example.com");
      await sql`UPDATE volunteers SET manager_id = ${katrin} WHERE user_id = ${jonas}`;
      await assert.rejects(managerAction(sql, katrin, "delete", { password: "nope" }), /incorrect/);
      await managerAction(sql, katrin, "delete", PASSWORD);
      assert.equal(await count(sql, sql`SELECT count(*)::int AS n FROM users WHERE id = ${katrin}`), 0);
      assert.equal(await count(sql, sql`SELECT count(*)::int AS n FROM manager_cities WHERE manager_id = ${katrin}`), 0);
      const [v] = await sql`SELECT manager_id FROM volunteers WHERE user_id = ${jonas}`;
      assert.equal(v.manager_id, null);
    });
  });

  test("manager: a pending manager can always delete the account", async () => {
    await inRollback(async (sql) => {
      const julia = await userId(sql, "julia.berger@example.com");
      await managerAction(sql, julia, "delete", PASSWORD);
      assert.equal(await count(sql, sql`SELECT count(*)::int AS n FROM users WHERE id = ${julia}`), 0);
    });
  });
});
