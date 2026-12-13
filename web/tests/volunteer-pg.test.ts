// Tests for the volunteer part that uses PostgreSQL (lib/pg/volunteer.ts).
// They need the local database (backend/docker-compose.yml) and DATABASE_URL in .env.
// Every test runs inside a transaction that is rolled back, so the database stays unchanged.
// Without DATABASE_URL the tests are skipped.
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import postgres from "postgres";
import { Validation } from "../lib/pg/common";
import { ZodError } from "zod";
import { loginPostgres } from "../lib/pg/common";
import {
  registerVolunteer,
  volunteerAction,
  volunteerView,
  memberId,
  type Sql,
} from "../lib/pg/volunteer";

if (!process.env.DATABASE_URL) {
  try {
    process.loadEnvFile(".env");
  } catch {
    // no .env file: the tests below are skipped
  }
}
const url = process.env.DATABASE_URL;
const db = url ? postgres(url, { max: 1, onnotice: () => {} }) : undefined;
after(() => db?.end({ timeout: 1 }));

class Rollback extends Error {}
/** Runs `work` in a transaction and always rolls it back. */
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

const office = { office: { address: "", hours: "", phone: "", email: "" } };
const signUp = {
  first: "Test",
  last: "Volunteer",
  email: "test.volunteer@example.com",
  password: "careconnect123",
  phone: "+43 660 000 0000",
  city: "Linz",
  gender: "female",
  birthYear: "1995",
  skills: ["Cooking", "Patience"],
  interests: "Gardening",
  motivation: "",
  agree: true,
};

/** A new approved volunteer, so tests do not depend on seed dates. */
async function fixture(sql: Sql) {
  const userId = await registerVolunteer(sql, signUp);
  await sql`UPDATE users SET account_status = 'approved' WHERE id = ${userId}`;
  /**
   * A request `days` from today at `hour` (Vienna time), for a new person in Linz
   * (one person can have only one request per day: one_visit_per_day_per_recipient).
   */
  async function request(days: number, hour: number, status = "open", extra: { volunteer?: number; previous?: number } = {}) {
    const [recipient] = await sql<{ id: number }[]>`
      INSERT INTO care_recipients (full_name, birth_year, city_id, about, emergency_name, emergency_phone)
      SELECT 'Test Person', 1940, id, 'Private note', 'Test Contact', '+43 1 234' FROM cities WHERE name = 'Linz'
      RETURNING id::int AS id`;
    const [r] = await sql<{ id: number }[]>`
      INSERT INTO visit_requests (care_recipient_id, title, activity_id, starts_at, duration_minutes,
                                  meeting_address, status, volunteer_id, previous_volunteer_id)
      SELECT ${recipient.id}, ${"Test visit " + days + "/" + hour}, a.id,
             (date_trunc('day', now() AT TIME ZONE 'Europe/Vienna')
               + make_interval(days => ${days}, hours => ${hour})) AT TIME ZONE 'Europe/Vienna',
             60, 'Teststrasse 1, 4020 Linz', ${status}, ${extra.volunteer ?? null}, ${extra.previous ?? null}
      FROM activities a WHERE a.name = 'Walk outside'
      RETURNING id::int AS id`;
    return r.id;
  }
  const view = async () => (await volunteerView(sql, userId, office))!;
  return { userId, me: memberId(userId), request, view };
}

describe("volunteers in PostgreSQL", { skip: !db && "DATABASE_URL is not set" }, () => {
  test("sign-up saves users, volunteers and volunteer_skills; login checks password_hash", async () => {
    await inRollback(async (sql) => {
      await assert.rejects(registerVolunteer(sql, { ...signUp, city: "" }), ZodError);
      await assert.rejects(registerVolunteer(sql, { ...signUp, city: "Paris" }), /Choose a city/);
      const id = await registerVolunteer(sql, signUp);
      const [row] = await sql`
        SELECT u.full_name, u.account_status, u.password_hash, c.name AS city, v.gender, v.birth_year
        FROM users u JOIN volunteers v ON v.user_id = u.id JOIN cities c ON c.id = v.city_id
        WHERE u.id = ${id}`;
      assert.equal(row.full_name, "Test Volunteer");
      assert.equal(row.account_status, "pending");
      assert.match(row.password_hash, /^pbkdf2\$100000\$[^$]+\$[0-9a-f]{64}$/);
      assert.equal(row.city, "Linz");
      assert.equal(row.birth_year, 1995);
      const view = (await volunteerView(sql, id, office))!;
      assert.deepEqual(view.me!.skillList, ["Cooking", "Patience"]);
      assert.deepEqual(view.options.cities, ["Graz", "Linz", "Vienna"]);

      await assert.rejects(registerVolunteer(sql, signUp), /already registered/);
      // A new volunteer waits for a manager's approval and cannot sign in yet
      await assert.rejects(loginPostgres(sql, "TEST.volunteer@example.com", "careconnect123"), /waiting for a manager/);
      await sql`UPDATE users SET account_status = 'approved' WHERE id = ${id}`;
      assert.equal((await loginPostgres(sql, "TEST.volunteer@example.com", "careconnect123"))?.id, id);
      await assert.rejects(loginPostgres(sql, signUp.email, "wrong-password"), Validation);
      assert.equal((await loginPostgres(sql, "nobody@example.com", "careconnect123"))?.id, undefined);
    });
  });

  test("seed users share the test password; every role logs in", async () => {
    await inRollback(async (sql) => {
      assert.ok((await loginPostgres(sql, "jonas.bauer@example.com", "careconnect123"))?.id);
      assert.equal((await loginPostgres(sql, "claudia.schwarz@example.com", "careconnect123"))?.role, "relative");
      assert.equal((await loginPostgres(sql, "katrin.lehner@example.com", "careconnect123"))?.role, "manager");
    });
  });

  test("account settings update city, skills and name", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      await volunteerAction(sql, f.userId, "settings", {
        ...signUp,
        first: "Renamed",
        city: "Graz",
        skills: ["Music"],
      });
      const me = (await f.view()).me!;
      assert.equal(me.first, "Renamed");
      assert.equal(me.city, "Graz");
      assert.deepEqual(me.skillList, ["Music"]);
      await volunteerAction(sql, f.userId, "password", { current: "careconnect123", password: "new-password-1" });
      assert.equal((await loginPostgres(sql, signUp.email, "new-password-1"))?.id, f.userId);
    });
  });

  test("account settings empty an embedding only when its text changes", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const fake = sql`array_fill(0.1::real, ARRAY[768])::vector`;
      await sql`UPDATE volunteers SET interests_embedding = ${fake}, help_embedding = ${fake}
                WHERE user_id = ${f.userId}`;
      const empty = async () =>
        (await sql`SELECT interests_embedding IS NULL AS i, help_embedding IS NULL AS h
                   FROM volunteers WHERE user_id = ${f.userId}`)[0];
      // Nothing that feeds an embedding changed (only the city)
      assert.deepEqual(await volunteerAction(sql, f.userId, "settings", { ...signUp, city: "Graz" }), { embed: false });
      assert.deepEqual({ ...(await empty()) }, { i: false, h: false });
      // Skills changed: only help_embedding is emptied
      assert.deepEqual(await volunteerAction(sql, f.userId, "settings", { ...signUp, skills: ["Music"] }), { embed: true });
      assert.deepEqual({ ...(await empty()) }, { i: false, h: true });
      // Interests changed: interests_embedding is emptied
      await volunteerAction(sql, f.userId, "settings", { ...signUp, skills: ["Music"], interests: "Chess" });
      assert.deepEqual({ ...(await empty()) }, { i: true, h: true });
    });
  });

  test("feed shows the address but not the profile before Accept", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const id = await f.request(3, 10);
      const before = (await f.view()).visits.find((v) => v.id === String(id))!;
      assert.equal(before.address, "Teststrasse 1, 4020 Linz");
      assert.equal(before.recipient, "");
      await volunteerAction(sql, f.userId, "accept", { id });
      const view = await f.view();
      const after = view.visits.find((v) => v.id === String(id))!;
      assert.equal(after.status, "confirmed");
      assert.equal(after.volunteer, f.me);
      assert.equal(view.people[0].about, "Private note");
    });
  });

  test("accept: one visit per day; pending volunteers cannot accept", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const morning = await f.request(3, 9),
        afternoon = await f.request(3, 15),
        nextDay = await f.request(4, 9);
      await volunteerAction(sql, f.userId, "accept", { id: morning });
      await assert.rejects(volunteerAction(sql, f.userId, "accept", { id: afternoon }), /one visit per day/);
      await volunteerAction(sql, f.userId, "accept", { id: nextDay });
      await sql`UPDATE users SET account_status = 'pending' WHERE id = ${f.userId}`;
      await assert.rejects(volunteerAction(sql, f.userId, "accept", { id: afternoon }), /approval required/);
    });
  });

  test("decline a suggestion: reason required, saved to visit_declines, note shown before", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const id = await f.request(5, 10);
      await sql`INSERT INTO visit_suggestions (volunteer_id, visit_request_id, note)
                VALUES (${f.userId}, ${id}, 'You would be a good fit.')`;
      let visit = (await f.view()).visits.find((v) => v.id === String(id))!;
      assert.deepEqual(visit.offers, [f.me]);
      assert.equal(visit.note, "You would be a good fit.");
      await assert.rejects(volunteerAction(sql, f.userId, "decline", { id, reason: "  " }), ZodError);
      await volunteerAction(sql, f.userId, "decline", { id, reason: "I am away that week." });
      const [d] = await sql`SELECT reason FROM visit_declines WHERE visit_request_id = ${id} AND volunteer_id = ${f.userId}`;
      assert.equal(d.reason, "I am away that week.");
      visit = (await f.view()).visits.find((v) => v.id === String(id))!;
      assert.deepEqual(visit.offers, []);
      assert.equal(visit.status, "open");
    });
  });

  test("decline a visit already taken: back to open without a volunteer, not rescheduled", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const id = await f.request(6, 10);
      await volunteerAction(sql, f.userId, "accept", { id });
      await volunteerAction(sql, f.userId, "cancel", { id, reason: "I am ill." });
      const [r] = await sql`SELECT status, volunteer_id, previous_volunteer_id FROM visit_requests WHERE id = ${id}`;
      assert.equal(r.status, "open");
      assert.equal(r.volunteer_id, null);
      assert.equal(r.previous_volunteer_id, null);
      const [{ count }] = await sql`SELECT count(*)::int AS count FROM visit_declines WHERE visit_request_id = ${id}`;
      assert.equal(count, 1);
    });
  });

  test("rescheduled: shown to the previous volunteer, who can accept again", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const id = await f.request(7, 10, "rescheduled", { previous: f.userId });
      const visit = (await f.view()).visits.find((v) => v.id === String(id))!;
      assert.equal(visit.status, "rescheduled");
      assert.deepEqual(visit.previous, [f.me]);
      await volunteerAction(sql, f.userId, "accept", { id });
      assert.equal((await f.view()).visits.find((v) => v.id === String(id))!.status, "confirmed");
    });
  });

  test("report: only after the visit; saves duration_result and completes the visit", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const future = await f.request(2, 10, "confirmed", { volunteer: f.userId });
      const past = await f.request(-2, 10, "confirmed", { volunteer: f.userId });
      const report = { impression: "Mixed", duration: "shorter", notes: "We went for a short walk." };
      await assert.rejects(volunteerAction(sql, f.userId, "report", { ...report, id: future }), /after the visit/);
      await assert.rejects(volunteerAction(sql, f.userId, "report", { ...report, duration: "", id: past }), ZodError);
      await volunteerAction(sql, f.userId, "report", { ...report, id: past });
      const [r] = await sql`
        SELECT vr.status, rep.impression, rep.duration_result
        FROM visit_requests vr JOIN visit_reports rep ON rep.visit_request_id = vr.id WHERE vr.id = ${past}`;
      assert.deepEqual({ ...r }, { status: "completed", impression: "mixed", duration_result: "shorter" });
      const view = await f.view();
      assert.equal(view.visits.find((v) => v.id === String(past))!.report?.duration, "shorter");
      assert.equal(view.me!.hours, 1); // volunteer_stats: 60 planned minutes of a completed, reported visit
    });
  });
});
