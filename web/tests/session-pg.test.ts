// Tests for login sessions in the sessions table (lib/pg/session.ts) and for who may change what.
// They replace his old workflow.test.ts, which tested the old JSON document storage.
// They need the local database (backend/docker-compose.yml) and DATABASE_URL in .env.
// Every test runs inside a transaction that is rolled back.
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import postgres from "postgres";
import { loginPostgres, type Sql } from "../lib/pg/common";
import { digest } from "../lib/pg/password";
import { endSession, sessionUser, startSession } from "../lib/pg/session";
import { volunteerAction } from "../lib/pg/volunteer";
import { relativeAction } from "../lib/pg/relative";
import { managerAction } from "../lib/pg/manager";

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
const userId = async (sql: Sql, email: string) =>
  (await sql<{ id: number }[]>`SELECT id::int AS id FROM users WHERE email = ${email}`)[0].id;

describe("sessions in PostgreSQL", { skip: !db && "DATABASE_URL is not set" }, () => {
  test("only approved volunteers and managers sign in; relatives always; old sessions stop working", async () => {
    await inRollback(async (sql) => {
      // Pending volunteer and pending manager: the right password, but no sign-in yet
      await assert.rejects(loginPostgres(sql, "sarah.eder@example.com", "careconnect123"), /waiting for a manager’s approval/);
      await assert.rejects(loginPostgres(sql, "julia.berger@example.com", "careconnect123"), /waiting for a manager’s approval/);
      // A wrong password still gives the normal message, not the status
      await assert.rejects(loginPostgres(sql, "sarah.eder@example.com", "wrong-password"), (e: Error) => !/approval/.test(e.message));
      // Declined
      const sarah = await userId(sql, "sarah.eder@example.com");
      await sql`UPDATE users SET account_status = 'declined' WHERE id = ${sarah}`;
      await assert.rejects(loginPostgres(sql, "sarah.eder@example.com", "careconnect123"), /was not approved/);
      // Relatives are approved at sign-up and sign in as before
      assert.equal((await loginPostgres(sql, "peter.weber@example.com", "careconnect123"))?.role, "relative");

      // A session from before stops working when the account is no longer approved
      const jonas = await userId(sql, "jonas.bauer@example.com");
      const token = await startSession(sql, jonas);
      assert.equal(await sessionUser(sql, token), jonas);
      await sql`UPDATE users SET account_status = 'pending' WHERE id = ${jonas}`;
      assert.equal(await sessionUser(sql, token), undefined);
      await sql`UPDATE users SET account_status = 'approved' WHERE id = ${jonas}`;
      assert.equal(await sessionUser(sql, token), jonas);
    });
  });

  test("login saves only the hash; the session finds the user; logout deletes it", async () => {
    await inRollback(async (sql) => {
      const jonas = await userId(sql, "jonas.bauer@example.com");
      const token = await startSession(sql, jonas);
      const rows = await sql`SELECT token_hash, expires_at FROM sessions WHERE user_id = ${jonas}`;
      assert.equal(rows.length, 1);
      assert.equal(rows[0].token_hash, await digest(token));
      assert.notEqual(rows[0].token_hash, token);
      const days = (rows[0].expires_at.getTime() - Date.now()) / 86400000;
      assert.ok(days > 6.9 && days <= 7, "valid for 7 days");

      assert.equal(await sessionUser(sql, token), jonas);
      assert.equal(await sessionUser(sql, token + "x"), undefined);
      assert.equal(await sessionUser(sql, ""), undefined);

      await endSession(sql, token);
      assert.equal(await sessionUser(sql, token), undefined);
      assert.equal((await sql`SELECT count(*)::int AS n FROM sessions WHERE user_id = ${jonas}`)[0].n, 0);
    });
  });

  test("an expired session is ignored and removed at the next login; a new login replaces the old one", async () => {
    await inRollback(async (sql) => {
      const jonas = await userId(sql, "jonas.bauer@example.com");
      const old = await startSession(sql, jonas);
      await sql`UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE token_hash = ${await digest(old)}`;
      assert.equal(await sessionUser(sql, old), undefined);

      const first = await startSession(sql, jonas);
      assert.equal((await sql`SELECT count(*)::int AS n FROM sessions WHERE token_hash = ${await digest(old)}`)[0].n, 0);
      // Logging in again in the same browser ends the browser's previous session
      const second = await startSession(sql, jonas, first);
      assert.equal(await sessionUser(sql, first), undefined);
      assert.equal(await sessionUser(sql, second), jonas);
    });
  });

  test("deleting a user deletes their sessions", async () => {
    await inRollback(async (sql) => {
      const [{ id }] = await sql<{ id: number }[]>`
        INSERT INTO users (role, full_name, email, phone, password_hash, consent_at)
        VALUES ('manager', 'Gone Soon', 'gone.soon@example.com', '+43 1', 'x', now())
        RETURNING id::int AS id`;
      const token = await startSession(sql, id);
      await sql`DELETE FROM users WHERE id = ${id}`;
      assert.equal(await sessionUser(sql, token), undefined);
      assert.equal((await sql`SELECT count(*)::int AS n FROM sessions WHERE user_id = ${id}`)[0].n, 0);
    });
  });
});

describe("only approved managers edit guidelines", { skip: !db && "DATABASE_URL is not set" }, () => {
  test("volunteers, relatives and pending managers are refused", async () => {
    await inRollback(async (sql) => {
      const guide = { title: "Not allowed", body: "Text" };
      const before = (await sql`SELECT count(*)::int AS n FROM guidelines`)[0].n;
      const jonas = await userId(sql, "jonas.bauer@example.com");
      const claudia = await userId(sql, "claudia.schwarz@example.com");
      const julia = await userId(sql, "julia.berger@example.com"); // pending manager
      await assert.rejects(volunteerAction(sql, jonas, "guide", guide), /access/);
      await assert.rejects(volunteerAction(sql, jonas, "deleteGuide", { id: "1" }), /access/);
      await assert.rejects(relativeAction(sql, claudia, "guide", guide), /access/);
      await assert.rejects(relativeAction(sql, claudia, "deleteGuide", { id: "1" }), /access/);
      await assert.rejects(managerAction(sql, julia, "guide", guide), /waiting for approval/);
      await assert.rejects(managerAction(sql, julia, "deleteGuide", { id: "1" }), /waiting for approval/);
      assert.equal((await sql`SELECT count(*)::int AS n FROM guidelines`)[0].n, before);
    });
  });
});
