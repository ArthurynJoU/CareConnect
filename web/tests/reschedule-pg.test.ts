// Tests for Exercise 8 fixes, against the local database (rolled back after each test):
//  - a relative reschedules a visit (lib/pg/relative.ts, action "reschedule");
//  - which SMS text each change produces (lib/pg/sms.ts; the route sends it after the commit);
//  - the Suggest list when the recommender is down (lib/pg/manager.ts, availableVolunteers).
// Nothing is sent: the actions only return the text.
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import postgres from "postgres";
import { memberId, type Sql } from "../lib/pg/common";
import { managerRecommendations } from "../lib/pg/manager";
import { relativeAction } from "../lib/pg/relative";
import {
  acceptedText,
  cancelledByFamilyText,
  rescheduledText,
  volunteerCannotComeText,
} from "../lib/pg/sms";
import { volunteerAction, volunteerView } from "../lib/pg/volunteer";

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

const office = { office: { address: "", hours: "", phone: "", email: "" } };
const userId = async (sql: Sql, email: string) =>
  (await sql<{ id: number }[]>`SELECT id::int AS id FROM users WHERE email = ${email}`)[0].id;
const DAY = 86400000;

/**
 * Claudia Schwarz is the relative of Maria Schwarz (Linz). Visits are far in the future, at
 * 10:00 Vienna time, so they do not meet the seed visits.
 */
async function fixture(sql: Sql) {
  const claudia = await userId(sql, "claudia.schwarz@example.com");
  const jonas = await userId(sql, "jonas.bauer@example.com");
  const [{ id: maria }] = await sql<{ id: number }[]>`
    SELECT id::int AS id FROM care_recipients WHERE full_name = 'Maria Schwarz'`;
  const [{ id: walter }] = await sql<{ id: number }[]>`
    SELECT id::int AS id FROM care_recipients WHERE full_name = 'Walter Huber'`;
  /** A visit `days` from now at 10:00 Vienna time. */
  async function visit(days: number, status: string, volunteer: number | null = null, person = maria) {
    const [r] = await sql<{ id: number; starts_at: Date }[]>`
      INSERT INTO visit_requests (care_recipient_id, created_by, title, activity_id, starts_at,
                                  duration_minutes, meeting_address, status, volunteer_id)
      SELECT ${person}, ${person === maria ? claudia : null}, 'Read the paper', a.id,
             ((now() AT TIME ZONE 'Europe/Vienna')::date + ${days}::int + time '10:00')
               AT TIME ZONE 'Europe/Vienna',
             60, 'Teststrasse 1', ${status}, ${volunteer}
      FROM activities a WHERE a.name = 'Music'
      RETURNING id::int AS id, starts_at`;
    return r;
  }
  return { claudia, jonas, maria, walter, visit };
}

describe("reschedule and SMS in PostgreSQL", { skip: !db && "DATABASE_URL is not set" }, () => {
  test("reschedule with a confirmed volunteer: rescheduled, the volunteer loses the slot and can accept again", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const r = await f.visit(200, "confirmed", f.jonas);
      const start = r.starts_at.getTime() + DAY + 2 * 3600000; // next day, 12:00
      const result = await relativeAction(sql, f.claudia, "reschedule", { id: r.id, start, minutes: 90 });
      assert.equal(result?.sms, rescheduledText("Jonas Bauer", "Read the paper", new Date(start)));
      assert.match(result!.sms!, /^For Jonas Bauer: the time of 'Read the paper' changed to /);

      const [row] = await sql`
        SELECT status, volunteer_id, previous_volunteer_id::int AS previous, starts_at, duration_minutes
        FROM visit_requests WHERE id = ${r.id}`;
      assert.equal(row.status, "rescheduled");
      assert.equal(row.volunteer_id, null);
      assert.equal(row.previous, f.jonas);
      assert.equal(row.starts_at.getTime(), start);
      assert.equal(row.duration_minutes, 90);

      // Jonas sees it as rescheduled (it was his) and can accept it again
      const seen = (await volunteerView(sql, f.jonas, office))!.visits.find((v) => v.id === String(r.id))!;
      assert.equal(seen.status, "rescheduled");
      assert.deepEqual(seen.previous, [memberId(f.jonas)]);
      const accepted = await volunteerAction(sql, f.jonas, "accept", { id: r.id });
      assert.equal(accepted?.sms, acceptedText("Claudia Schwarz", "Jonas Bauer", "Read the paper", new Date(start)));
      const [again] = await sql`SELECT status, volunteer_id::int AS v FROM visit_requests WHERE id = ${r.id}`;
      assert.deepEqual({ ...again }, { status: "confirmed", v: f.jonas });
    });
  });

  test("reschedule without a volunteer keeps the status and sends no SMS; suggestions are kept", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const open = await f.visit(210, "open");
      const katrin = await userId(sql, "katrin.lehner@example.com");
      await sql`INSERT INTO visit_suggestions (manager_id, volunteer_id, visit_request_id, note)
                VALUES (${katrin}, ${f.jonas}, ${open.id}, 'Maria likes music.')`;
      const result = await relativeAction(sql, f.claudia, "reschedule", {
        id: open.id,
        start: open.starts_at.getTime() + 3600000,
        minutes: 60,
      });
      assert.equal(result?.sms, undefined);
      assert.equal((await sql`SELECT status FROM visit_requests WHERE id = ${open.id}`)[0].status, "open");
      assert.equal((await sql`SELECT count(*)::int AS n FROM visit_suggestions WHERE visit_request_id = ${open.id}`)[0].n, 1);

      const pending = await f.visit(212, "pending_approval");
      await relativeAction(sql, f.claudia, "reschedule", { id: pending.id, start: pending.starts_at.getTime() + DAY, minutes: 45 });
      assert.equal((await sql`SELECT status FROM visit_requests WHERE id = ${pending.id}`)[0].status, "pending_approval");

      // Same time again, a past time, someone else's visit, a cancelled visit
      await assert.rejects(
        relativeAction(sql, f.claudia, "reschedule", { id: open.id, start: open.starts_at.getTime() + 3600000, minutes: 60 }),
        /same as before/,
      );
      await assert.rejects(
        relativeAction(sql, f.claudia, "reschedule", { id: open.id, start: Date.now() - DAY, minutes: 60 }),
        /in the future/,
      );
      const peter = await userId(sql, "peter.weber@example.com");
      await assert.rejects(
        relativeAction(sql, peter, "reschedule", { id: open.id, start: open.starts_at.getTime() + DAY, minutes: 60 }),
        /can no longer be changed/,
      );
      const cancelled = await f.visit(214, "cancelled");
      await assert.rejects(
        relativeAction(sql, f.claudia, "reschedule", { id: cancelled.id, start: cancelled.starts_at.getTime() + DAY, minutes: 60 }),
        /can no longer be changed/,
      );
    });
  });

  test("one visit per day: the new date must be free for the person; nothing changes", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const a = await f.visit(220, "confirmed", f.jonas);
      const b = await f.visit(221, "open");
      await assert.rejects(
        relativeAction(sql, f.claudia, "reschedule", { id: b.id, start: a.starts_at.getTime() + 4 * 3600000, minutes: 60 }),
        /Maria Schwarz already has a visit on this day \(“Read the paper”\)\. Only one visit per day is possible/,
      );
      const [row] = await sql`SELECT status, starts_at FROM visit_requests WHERE id = ${b.id}`;
      assert.equal(row.status, "open");
      assert.equal(row.starts_at.getTime(), b.starts_at.getTime());
      // A cancelled visit on that day does not block; a visit can move within its own day
      await sql`UPDATE visit_requests SET status = 'cancelled' WHERE id = ${a.id}`;
      await relativeAction(sql, f.claudia, "reschedule", { id: b.id, start: a.starts_at.getTime(), minutes: 60 });
      await relativeAction(sql, f.claudia, "reschedule", { id: b.id, start: a.starts_at.getTime() + 3600000, minutes: 60 });
    });
  });

  test("SMS texts: cancelled by the family, cancelled by the volunteer, and none without a volunteer", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      // The family cancels a confirmed visit -> for the volunteer
      const c = await f.visit(230, "confirmed", f.jonas);
      const cancelled = await relativeAction(sql, f.claudia, "cancel", { id: c.id });
      assert.equal(cancelled?.sms, cancelledByFamilyText("Jonas Bauer", "Read the paper", c.starts_at));
      assert.match(cancelled!.sms!, /^For Jonas Bauer: 'Read the paper' on .+ was cancelled by the family\.$/);

      // The family cancels an open visit -> no SMS
      const o = await f.visit(231, "open");
      assert.equal((await relativeAction(sql, f.claudia, "cancel", { id: o.id }))?.sms, undefined);

      // The volunteer cancels after confirming -> for the relative
      const t = await f.visit(232, "confirmed", f.jonas);
      const freed = await volunteerAction(sql, f.jonas, "cancel", { id: t.id, reason: "I am ill." });
      assert.equal(freed?.sms, volunteerCannotComeText("Claudia Schwarz", "Jonas Bauer", "Read the paper", t.starts_at));
      assert.match(freed!.sms!, /^For Claudia Schwarz: Jonas Bauer cannot come to 'Read the paper' on .+\. The visit is open again/);

      // Declining a suggestion (never confirmed) -> no SMS
      const s = await f.visit(233, "open");
      const katrin = await userId(sql, "katrin.lehner@example.com");
      await sql`INSERT INTO visit_suggestions (manager_id, volunteer_id, visit_request_id)
                VALUES (${katrin}, ${f.jonas}, ${s.id})`;
      assert.equal((await volunteerAction(sql, f.jonas, "decline", { id: s.id, reason: "No time." }))?.sms, undefined);
    });
  });

  test("Suggest without the recommender: available volunteers by name, with the recommender's filters", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const katrin = await userId(sql, "katrin.lehner@example.com");
      const petra = await userId(sql, "petra.lang@example.com");
      const markus = await userId(sql, "markus.wimmer@example.com");
      await sql`UPDATE care_recipients SET preferred_volunteer_gender = 'any', preferred_volunteer_age = 'any'
                WHERE id = ${f.maria}`;
      const r = await f.visit(240, "open");
      await f.visit(240, "confirmed", petra, f.walter); // Petra is busy that day
      await sql`INSERT INTO visit_declines (visit_request_id, volunteer_id, reason)
                VALUES (${r.id}, ${markus}, 'No time.')`; // Markus said no to this request

      const down = "http://127.0.0.1:1"; // nothing listens here
      const list = await managerRecommendations(sql, katrin, r.id, down);
      // Not: Sarah (pending), Petra (busy), Markus (declined), anyone outside Linz
      assert.deepEqual(list, {
        status: "fallback",
        items: [
          { volunteer: memberId(await userId(sql, "hanna.leitner@example.com")), name: "Hanna Leitner" },
          { volunteer: memberId(f.jonas), name: "Jonas Bauer" },
        ],
      });

      // The person's preferences: only women -> Jonas is left out; under 30 -> Hanna (born 2002) stays
      await sql`UPDATE care_recipients SET preferred_volunteer_gender = 'female', preferred_volunteer_age = 'under_30'
                WHERE id = ${f.maria}`;
      const women = await managerRecommendations(sql, katrin, r.id, down);
      assert.deepEqual(women.status === "fallback" && women.items.map((v) => v.name), ["Hanna Leitner"]);
    });
  });
});
