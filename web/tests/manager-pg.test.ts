// Tests for the manager part that uses PostgreSQL (lib/pg/manager.ts) and the recommender call.
// They need the local database (backend/docker-compose.yml) and DATABASE_URL in .env.
// Every database test runs inside a transaction that is rolled back.
// The recommender is replaced by a small local test server, so it does not need to run.
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";
import postgres from "postgres";
import { ZodError } from "zod";
import { loginPostgres, memberId, type Sql } from "../lib/pg/common";
import {
  managerAction,
  managerRecommendations,
  managerView,
  registerManager,
} from "../lib/pg/manager";
import { registerRelative, relativeAction, relativeView } from "../lib/pg/relative";
import { volunteerView } from "../lib/pg/volunteer";
import { fetchRecommendations } from "../lib/pg/recommender";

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

/** Seed managers and volunteers, plus a new person and requests in Linz and Vienna. */
async function fixture(sql: Sql) {
  const katrin = await userId(sql, "katrin.lehner@example.com"); // Linz and Graz
  const sabine = await userId(sql, "sabine.mayrhofer@example.com"); // Vienna, may approve managers
  const julia = await userId(sql, "julia.berger@example.com"); // pending manager, no city
  const sarah = await userId(sql, "sarah.eder@example.com"); // pending volunteer, Linz
  const david = await userId(sql, "david.horvath@example.com"); // pending volunteer, Vienna
  const jonas = await userId(sql, "jonas.bauer@example.com"); // approved volunteer, Linz
  const anna = await userId(sql, "anna.wolf@example.com"); // approved volunteer, Vienna

  /** A person in `city` and one request `days` from now with `status`. */
  async function request(city: string, days: number, status = "pending_approval") {
    const [r] = await sql<{ id: number; recipient: number }[]>`
      WITH p AS (
        INSERT INTO care_recipients (full_name, birth_year, city_id, emergency_name, emergency_phone)
        SELECT ${"Test Person " + city}, 1940, id, 'Contact', '+43 1 234' FROM cities WHERE name = ${city}
        RETURNING id)
      INSERT INTO visit_requests (care_recipient_id, title, activity_id, starts_at, duration_minutes,
                                  meeting_address, status)
      SELECT p.id, ${"Test request " + city}, a.id, now() + make_interval(days => ${days}), 60,
             'Teststrasse 1', ${status}
      FROM p, activities a WHERE a.name = 'Music'
      RETURNING id::int AS id, care_recipient_id::int AS recipient`;
    return r;
  }
  return { katrin, sabine, julia, sarah, david, jonas, anna, request };
}

describe("managers in PostgreSQL", { skip: !db && "DATABASE_URL is not set" }, () => {
  test("managers log in; a new manager is pending (no automatic approval)", async () => {
    await inRollback(async (sql) => {
      assert.equal((await loginPostgres(sql, "katrin.lehner@example.com", "careconnect123"))?.role, "manager");
      const id = await registerManager(sql, {
        first: "New",
        last: "Manager",
        email: "new.manager@example.com",
        phone: "+43 660 000 0000",
        password: "careconnect123",
        agree: true,
      });
      const [row] = await sql`
        SELECT u.account_status, m.can_approve_managers FROM users u JOIN managers m ON m.user_id = u.id
        WHERE u.id = ${id}`;
      assert.deepEqual({ ...row }, { account_status: "pending", can_approve_managers: false });
      const view = (await managerView(sql, id, office))!;
      assert.equal(view.me?.status, "pending");
      assert.equal(view.visits.length, 0);
      await assert.rejects(managerAction(sql, id, "guide", { title: "x", body: "y" }), /waiting for approval/);
    });
  });

  test("own cities: Katrin sees Linz and Graz, Sabine sees Vienna", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const linz = await f.request("Linz", 5),
        vienna = await f.request("Vienna", 5);
      const k = (await managerView(sql, f.katrin, office))!;
      const s = (await managerView(sql, f.sabine, office))!;
      assert.deepEqual(k.me?.cities, ["Graz", "Linz"]);
      assert.ok(k.visits.some((v) => v.id === String(linz.id)));
      assert.ok(!k.visits.some((v) => v.id === String(vienna.id)));
      assert.ok(s.visits.some((v) => v.id === String(vienna.id)));
      assert.ok(!s.visits.some((v) => v.id === String(linz.id)));
      assert.ok(k.people.every((p) => p.city === "Linz" || p.city === "Graz"));
      assert.ok(s.people.every((p) => p.city === "Vienna"));
      // Accounts: Sarah (Linz) for Katrin, David (Vienna) and Julia (new manager) for Sabine
      const ids = (v: typeof k) => v.members.map((m) => m.id);
      assert.ok(ids(k).includes(memberId(f.sarah)) && !ids(k).includes(memberId(f.david)));
      assert.ok(!ids(k).includes(memberId(f.julia)));
      assert.ok(ids(s).includes(memberId(f.david)) && ids(s).includes(memberId(f.julia)));
      // Katrin cannot act on Vienna
      await assert.rejects(managerAction(sql, f.katrin, "review", { id: vienna.id, status: "approved" }), /access/);
      await assert.rejects(managerAction(sql, f.katrin, "approve", { id: memberId(f.david), status: "approved" }), /access/);
      await assert.rejects(managerRecommendations(sql, f.katrin, vienna.id, "http://127.0.0.1:1"), /access/);
    });
  });

  test("accounts: volunteer gets this manager as leader; only Sabine approves Julia, with cities", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      await sql`UPDATE volunteers SET manager_id = NULL WHERE user_id = ${f.sarah}`;
      await managerAction(sql, f.katrin, "approve", { id: memberId(f.sarah), status: "approved" });
      const [sarah] = await sql`
        SELECT u.account_status, v.manager_id::int AS manager_id
        FROM users u JOIN volunteers v ON v.user_id = u.id WHERE u.id = ${f.sarah}`;
      assert.deepEqual({ ...sarah }, { account_status: "approved", manager_id: f.katrin });

      await assert.rejects(
        managerAction(sql, f.katrin, "approve", { id: memberId(f.julia), status: "approved", cities: ["Linz"] }),
        /Only some managers/,
      );
      await assert.rejects(
        managerAction(sql, f.sabine, "approve", { id: memberId(f.julia), status: "approved", cities: [] }),
        ZodError,
      );
      await managerAction(sql, f.sabine, "approve", { id: memberId(f.julia), status: "approved", cities: ["Graz"] });
      const julia = (await managerView(sql, f.julia, office))!;
      assert.equal(julia.me?.status, "approved");
      assert.deepEqual(julia.me?.cities, ["Graz"]);
    });
  });

  test("requests: approve sets open; decline needs a reason and the family sees it", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      // A family in Linz publishes two requests
      const { userId: relative } = await registerRelative(sql, {
        first: "Test", last: "Relative", email: "test.relative@example.com", phone: "+43 664 000 0000",
        password: "careconnect123", agree: true,
        person: { first: "Rosa", last: "Test", birthYear: "1941", city: "Linz", relationship: "daughter",
                  contact: "Test Relative", phone: "+43 664 000 0000" },
      });
      const rosa = (await relativeView(sql, relative, office))!.people[0].id;
      const publish = async (days: number) =>
        Number((await relativeAction(sql, relative, "publish", {
          recipient: rosa, title: "Walk " + days, activity: "Walk outside",
          start: Date.now() + days * 86400000, minutes: 60, address: "Testgasse 3, 4020 Linz",
        }))!.target);
      const a = await publish(5),
        b = await publish(6);

      await managerAction(sql, f.katrin, "review", { id: a, status: "approved" });
      assert.equal((await sql`SELECT status FROM visit_requests WHERE id = ${a}`)[0].status, "open");
      await assert.rejects(managerAction(sql, f.katrin, "review", { id: a, status: "approved" }), /already reviewed/);

      await assert.rejects(managerAction(sql, f.katrin, "review", { id: b, status: "declined", reason: " " }), ZodError);
      await managerAction(sql, f.katrin, "review", { id: b, status: "declined", reason: "Volunteers may not give medication." });
      const seen = (await relativeView(sql, relative, office))!.visits.find((v) => v.id === String(b))!;
      assert.equal(seen.status, "declined");
      assert.equal(seen.reason, "Volunteers may not give medication.");

      const past = await f.request("Linz", -1);
      await assert.rejects(managerAction(sql, f.katrin, "review", { id: past.id, status: "approved" }), /in the past/);
    });
  });

  test("suggest: saves visit_suggestions with note; the volunteer sees it; wrong volunteers refused", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const r = await f.request("Linz", 9, "open");
      await managerAction(sql, f.katrin, "suggest", {
        id: r.id,
        offers: [memberId(f.jonas)],
        note: "You know the area well.",
      });
      const rows = await sql`
        SELECT manager_id::int AS manager_id, note FROM visit_suggestions
        WHERE visit_request_id = ${r.id} AND volunteer_id = ${f.jonas}`;
      assert.deepEqual(rows.map((x) => ({ ...x })), [{ manager_id: f.katrin, note: "You know the area well." }]);
      const jonas = (await volunteerView(sql, f.jonas, office))!.visits.find((v) => v.id === String(r.id))!;
      assert.deepEqual(jonas.offers, [memberId(f.jonas)]);
      assert.equal(jonas.note, "You know the area well.");
      const k = (await managerView(sql, f.katrin, office))!;
      assert.deepEqual(k.visits.find((v) => v.id === String(r.id))!.offers, [memberId(f.jonas)]);

      // Suggesting again is ignored (UNIQUE), not an error
      await managerAction(sql, f.katrin, "suggest", { id: r.id, offers: [memberId(f.jonas)] });
      assert.equal((await sql`SELECT count(*)::int AS n FROM visit_suggestions WHERE visit_request_id = ${r.id}`)[0].n, 1);
      // Pending volunteer, volunteer from another city, nobody chosen, request not open
      await assert.rejects(managerAction(sql, f.katrin, "suggest", { id: r.id, offers: [memberId(f.sarah)] }), /approved volunteers/);
      await assert.rejects(managerAction(sql, f.katrin, "suggest", { id: r.id, offers: [memberId(f.anna)] }), /approved volunteers/);
      await assert.rejects(managerAction(sql, f.katrin, "suggest", { id: r.id, offers: [] }), ZodError);
      const confirmed = await f.request("Linz", 10, "confirmed");
      await assert.rejects(managerAction(sql, f.katrin, "suggest", { id: confirmed.id, offers: [memberId(f.jonas)] }), /open or rescheduled/);
    });
  });

  test("a suggestion to two volunteers: each sees it with the note; the profile shows completed visits", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const r = await f.request("Linz", 11, "open");
      const ella = await userId(sql, "ella.schmid@example.com").catch(() => undefined);
      const others = (await sql<{ id: number }[]>`
        SELECT u.id::int AS id FROM users u JOIN volunteers v ON v.user_id = u.id JOIN cities c ON c.id = v.city_id
        WHERE c.name = 'Linz' AND u.account_status = 'approved' AND u.id <> ${f.jonas} ORDER BY u.id LIMIT 1`).map((x) => x.id);
      const second = ella ?? others[0];
      await managerAction(sql, f.katrin, "suggest", {
        id: r.id,
        offers: [memberId(f.jonas), memberId(second)],
        note: "Maria likes music.",
      });
      for (const id of [f.jonas, second]) {
        const v = (await volunteerView(sql, id, office))!.visits.find((v) => v.id === String(r.id))!;
        assert.deepEqual(v.offers, [memberId(id)], "each volunteer sees only their own suggestion");
        assert.equal(v.note, "Maria likes music.");
      }

      // Volunteer profile for the manager: completed visits come from volunteer_stats
      const k = (await managerView(sql, f.katrin, office))!;
      const jonas = k.members.find((m) => m.id === memberId(f.jonas))!;
      const [stats] = await sql`SELECT completed_visits::int AS n FROM volunteer_stats WHERE volunteer_id = ${f.jonas}`;
      assert.equal(jonas.completedVisits, stats?.n ?? 0);
      assert.equal(jonas.city, "Linz");
    });
  });

  test("guidelines: add, edit and delete write to the guidelines table", async () => {
    await inRollback(async (sql) => {
      const f = await fixture(sql);
      const [{ max }] = await sql`SELECT max(sort_order)::int AS max FROM guidelines`;
      await managerAction(sql, f.katrin, "guide", { title: "Test guideline", body: "First text" });
      const [g] = await sql`SELECT id::int AS id, sort_order FROM guidelines WHERE title = 'Test guideline'`;
      assert.equal(g.sort_order, max + 1);
      await managerAction(sql, f.katrin, "guide", { id: String(g.id), title: "Test guideline", body: "New text" });
      assert.equal((await sql`SELECT body FROM guidelines WHERE id = ${g.id}`)[0].body, "New text");
      await managerAction(sql, f.katrin, "deleteGuide", { id: String(g.id) });
      assert.equal((await sql`SELECT count(*)::int AS n FROM guidelines WHERE id = ${g.id}`)[0].n, 0);
    });
  });
});

describe("recommender answers (test server instead of the real recommender)", () => {
  let server: Server, base: string;
  before(async () => {
    server = createServer((req, res) => {
      res.setHeader("Content-Type", "application/json");
      if (req.url === "/recommendations/1") {
        res.end(JSON.stringify([
          { rank: 2, volunteer_id: 5, full_name: "Lena Gruber", score: 0.41,
            factors: { familiarity: 0, shared_interests: 0.5, fit_for_task: 0.2, skill_match: 1 } },
          { rank: 1, volunteer_id: 4, full_name: "Jonas Bauer", score: 0.72,
            factors: { familiarity: 1, shared_interests: 0.6, fit_for_task: 0.5, skill_match: 1 } },
        ]));
      } else if (req.url === "/recommendations/2") {
        res.statusCode = 409;
        res.end(JSON.stringify({ detail: "Request 2 is confirmed. Recommendations are only made for open or rescheduled requests." }));
      } else {
        res.statusCode = 503;
        res.end(JSON.stringify({ detail: "Database not reachable" }));
      }
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  after(() => server.close());

  test("list in the recommender's order with score and factors", async () => {
    const r = await fetchRecommendations(1, base);
    assert.equal(r.status, "ok");
    if (r.status !== "ok") return;
    assert.deepEqual(r.items.map((i) => i.name), ["Jonas Bauer", "Lena Gruber"]);
    assert.deepEqual(r.items[0], {
      volunteer: "pg:4", name: "Jonas Bauer", score: 0.72,
      familiarity: 1, sharedInterests: 0.6, fitForTask: 0.5, skillMatch: 1,
    });
  });

  test("409 shows the API's message; 503 and a stopped recommender are 'unavailable'", async () => {
    assert.deepEqual(await fetchRecommendations(2, base), {
      status: "message",
      message: "Request 2 is confirmed. Recommendations are only made for open or rescheduled requests.",
    });
    assert.deepEqual(await fetchRecommendations(3, base), { status: "unavailable" });
    assert.deepEqual(await fetchRecommendations(1, "http://127.0.0.1:1"), { status: "unavailable" });
  });
});
