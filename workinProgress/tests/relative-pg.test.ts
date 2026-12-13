// Tests for the relative (family) part that uses PostgreSQL (lib/pg/relative.ts).
// They need the local database (backend/docker-compose.yml) and DATABASE_URL in .env.
// Every test runs inside a transaction that is rolled back, so the database stays unchanged.
// The recommender is never called here: the code only reports `embed: true` to the route.
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import postgres from "postgres";
import { ZodError } from "zod";
import { loginPostgres, type Sql } from "../lib/pg/common";
import { registerRelative, relativeAction, relativeView } from "../lib/pg/relative";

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
const person = {
  first: "Rosa",
  last: "Test",
  birthYear: "1941",
  city: "Graz",
  relationship: "daughter",
  contact: "Test Relative",
  phone: "+43 664 000 0000",
  about: "Former teacher",
  routine: "Naps after lunch",
  help: "Calm voice",
  avoid: "Loud music",
  interests: "Gardening and birds",
  mustKnow: "Uses a walking frame",
  preferredGender: "female",
  preferredAge: "over_60",
};
const signUp = {
  first: "Test",
  last: "Relative",
  email: "test.relative@example.com",
  password: "careconnect123",
  phone: "+43 664 000 0000",
  agree: true,
};

/** A new relative with one person (Rosa, Graz), and helpers for times and the view. */
async function fixture(sql: Sql) {
  const { userId, embed } = await registerRelative(sql, { ...signUp, person });
  let view = (await relativeView(sql, userId, office))!;
  const rosa = view.people[0];
  /** Milliseconds for `days` from today at `hour`, Vienna time. */
  async function at(days: number, hour: number) {
    const [{ ms }] = await sql<{ ms: number }[]>`
      SELECT (extract(epoch FROM (date_trunc('day', now() AT TIME ZONE 'Europe/Vienna')
              + make_interval(days => ${days}, hours => ${hour})) AT TIME ZONE 'Europe/Vienna') * 1000)::float8 AS ms`;
    return ms;
  }
  const request = async (days: number, hour: number, extra = {}) =>
    (await relativeAction(sql, userId, "publish", {
      recipient: rosa.id,
      title: "Garden walk",
      activity: "Walk outside",
      description: "Slowly, she likes the roses.",
      skills: ["Patience", "Sports"],
      start: await at(days, hour),
      minutes: 60,
      address: "Testgasse 3, 8010 Graz",
      ...extra,
    }))!.target!;
  const refresh = async () => (view = (await relativeView(sql, userId, office))!);
  return { userId, embed, rosa, at, request, refresh };
}

describe("relatives in PostgreSQL", { skip: !db && "DATABASE_URL is not set" }, () => {
  test("sign-up: approved relative, person with every profile column, login", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      assert.equal(f.embed, true); // a new person has no embedding yet
      const [row] = await sql`
        SELECT u.role, u.account_status, cr.birth_year, c.name AS city, cr.about, cr.daily_routine,
               cr.what_helps, cr.triggers, cr.topics_enjoyed, cr.must_know,
               cr.preferred_volunteer_gender, cr.preferred_volunteer_age,
               cr.emergency_name, cr.emergency_phone, crr.relationship
        FROM users u
        JOIN care_recipient_relatives crr ON crr.relative_id = u.id
        JOIN care_recipients cr ON cr.id = crr.care_recipient_id
        JOIN cities c ON c.id = cr.city_id
        WHERE u.id = ${f.userId}`;
      assert.deepEqual({ ...row }, {
        role: "relative",
        account_status: "approved",
        birth_year: 1941,
        city: "Graz",
        about: "Former teacher",
        daily_routine: "Naps after lunch",
        what_helps: "Calm voice",
        triggers: "Loud music",
        topics_enjoyed: "Gardening and birds",
        must_know: "Uses a walking frame",
        preferred_volunteer_gender: "female",
        preferred_volunteer_age: "over_60",
        emergency_name: "Test Relative",
        emergency_phone: "+43 664 000 0000",
        relationship: "daughter",
      });
      assert.equal(f.rosa.relationship, "daughter");
      assert.equal(f.rosa.mustKnow, "Uses a walking frame");
      assert.equal((await loginPostgres(sql, signUp.email, "careconnect123"))?.role, "relative");
      await assert.rejects(registerRelative(sql, { ...signUp, phone: "" }), ZodError);
    });
  });

  test("profile save: columns and relationship; embedding reset only when topics change", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const id = Number(f.rosa.id.slice(5));
      const fakeVector = sql`array_fill(0.1::real, ARRAY[768])::vector`;
      await sql`UPDATE care_recipients SET interests_embedding = ${fakeVector} WHERE id = ${id}`;
      const embeddingEmpty = async () =>
        (await sql`SELECT interests_embedding IS NULL AS e FROM care_recipients WHERE id = ${id}`)[0].e;

      // Same topics, other fields changed: the embedding stays
      let saved = await relativeAction(sql, f.userId, "person", {
        ...person, id: f.rosa.id, city: "Linz", relationship: "grandchild", avoid: "Crowds",
      });
      assert.deepEqual(saved, { target: f.rosa.id, embed: false });
      assert.equal(await embeddingEmpty(), false);
      const [row] = await sql`
        SELECT c.name AS city, cr.triggers, crr.relationship
        FROM care_recipients cr JOIN cities c ON c.id = cr.city_id
        JOIN care_recipient_relatives crr ON crr.care_recipient_id = cr.id WHERE cr.id = ${id}`;
      assert.deepEqual({ ...row }, { city: "Linz", triggers: "Crowds", relationship: "grandchild" });

      // Topics changed: the embedding is emptied and the route is told to call POST /embed
      saved = await relativeAction(sql, f.userId, "person", { ...person, id: f.rosa.id, interests: "Football" });
      assert.equal(saved?.embed, true);
      assert.equal(await embeddingEmpty(), true);

      // Another relative may not edit Rosa
      const other = await registerRelative(sql, { ...signUp, email: "other.relative@example.com" });
      await assert.rejects(
        relativeAction(sql, other.userId, "person", { ...person, id: f.rosa.id }),
        /don’t have access/,
      );
      await assert.rejects(
        relativeAction(sql, f.userId, "person", { ...person, id: f.rosa.id, birthYear: "" }),
        ZodError,
      );
    });
  });

  test("publish: pending_approval with title, activity, skills, full address; city from the person", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const id = Number(await f.request(3, 10));
      const [row] = await sql`
        SELECT vr.status, vr.title, a.name AS activity, vr.meeting_address, vr.created_by::int AS created_by,
               (SELECT array_agg(s.name ORDER BY s.name) FROM visit_request_skills rs
                JOIN skills s ON s.id = rs.skill_id WHERE rs.visit_request_id = vr.id) AS skills
        FROM visit_requests vr JOIN activities a ON a.id = vr.activity_id WHERE vr.id = ${id}`;
      assert.deepEqual({ ...row }, {
        status: "pending_approval",
        title: "Garden walk",
        activity: "Walk outside",
        meeting_address: "Testgasse 3, 8010 Graz",
        created_by: f.userId,
        skills: ["Patience", "Sports"],
      });
      const visit = (await f.refresh()).visits.find((v) => v.id === String(id))!;
      assert.equal(visit.status, "pending");
      assert.equal(visit.area, "Graz");
      await assert.rejects(f.request(-1, 10), /in the future/);
      await assert.rejects(f.request(4, 10, { title: "" }), ZodError);
      await assert.rejects(f.request(4, 10, { activity: "Skydiving" }), /Choose an activity/);
      const other = await registerRelative(sql, { ...signUp, email: "other.relative@example.com" });
      await assert.rejects(
        relativeAction(sql, other.userId, "publish", {
          recipient: f.rosa.id,
          title: "Not my person",
          activity: "Music",
          start: await f.at(9, 10),
          minutes: 60,
          address: "Testgasse 3, 8010 Graz",
        }),
        /don’t have access/,
      );
    });
  });

  test("one visit per day per person; a cancelled request frees the day", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const morning = await f.request(5, 9);
      await assert.rejects(f.request(5, 17), /already has a visit on this day/);
      await f.request(6, 9); // next day is fine
      await relativeAction(sql, f.userId, "cancel", { id: morning });
      await f.request(5, 17); // the cancelled one no longer holds the day
    });
  });

  test("cancel sets cancelled; declined shows the manager's reason; reports are read-only", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const a = await f.request(7, 10),
        b = await f.request(8, 10);
      await relativeAction(sql, f.userId, "cancel", { id: a });
      const [row] = await sql`SELECT status FROM visit_requests WHERE id = ${a}`;
      assert.equal(row.status, "cancelled");
      await assert.rejects(relativeAction(sql, f.userId, "cancel", { id: a }), /no longer be cancelled/);

      await sql`UPDATE visit_requests SET status = 'declined',
                decline_reason = 'Volunteers may not give medication.' WHERE id = ${b}`;
      const view = await f.refresh();
      const declined = view.visits.find((v) => v.id === b)!;
      assert.equal(declined.status, "declined");
      assert.equal(declined.reason, "Volunteers may not give medication.");
      assert.equal(view.visits.find((v) => v.id === a)!.status, "cancelled");
      await assert.rejects(relativeAction(sql, f.userId, "feedback", { id: b }), /only be read/);
    });
  });

  test("seed relative Claudia sees Maria, her visits and the reports", async () => {
    await inRollback(async (sql) => {
      const login = await loginPostgres(sql, "claudia.schwarz@example.com", "careconnect123");
      const view = (await relativeView(sql, login!.id, office))!;
      assert.deepEqual(view.people.map((p) => p.first + " " + p.last), ["Maria Schwarz"]);
      assert.ok(view.visits.some((v) => v.report?.duration));
      assert.ok(view.members.length > 0); // name of the volunteer who did the visits
      assert.ok(view.options.activities.some((a) => a.forWhom === "relative"));
    });
  });
});
