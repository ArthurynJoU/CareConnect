// Tests for the SMS after a volunteer accepts a visit (lib/pg/sms.ts).
// A small local test server plays the Android phone ("SMS Gateway for Android", Local Server mode).
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";
import postgres from "postgres";
import { type Sql } from "../lib/pg/common";
import { acceptedText, sendSms } from "../lib/pg/sms";
import { volunteerAction } from "../lib/pg/volunteer";

describe("sendSms", () => {
  let server: Server, base: string;
  const received: { url?: string; auth?: string; body: unknown }[] = [];
  before(async () => {
    server = createServer((req, res) => {
      let data = "";
      req.on("data", (c) => (data += c));
      req.on("end", () => {
        received.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(data) });
        res.statusCode = 202;
        res.end("{}");
      });
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  after(() => server.close());

  test("sends the text only to SMS_TO, with Basic auth, to /message", async () => {
    received.length = 0;
    await sendSms("CareConnect: test", {
      SMS_GATEWAY_URL: base,
      SMS_GATEWAY_USER: "sms",
      SMS_GATEWAY_PASSWORD: "secret",
      SMS_TO: "+43 660 000 0000",
    });
    assert.deepEqual(received, [
      {
        url: "/message",
        auth: "Basic " + Buffer.from("sms:secret").toString("base64"),
        body: { textMessage: { text: "CareConnect: test" }, phoneNumbers: ["+43 660 000 0000"] },
      },
    ]);
  });

  test("without the SMS_* variables nothing is sent", async () => {
    received.length = 0;
    await sendSms("CareConnect: test", { SMS_GATEWAY_URL: base, SMS_GATEWAY_USER: "sms" });
    assert.equal(received.length, 0);
  });

  test("a phone that does not answer does not throw", async () => {
    await sendSms("CareConnect: test", {
      SMS_GATEWAY_URL: "http://127.0.0.1:1",
      SMS_GATEWAY_USER: "sms",
      SMS_GATEWAY_PASSWORD: "secret",
      SMS_TO: "+43 660 000 0000",
    });
  });

  test("text: for whom, volunteer, title and Vienna date and time", () => {
    // 09:00 UTC in December = 10:00 in Vienna
    assert.equal(
      acceptedText("Claudia Schwarz", "Jonas Bauer", "Read the paper", new Date("2026-12-19T09:00:00Z")),
      "For Claudia Schwarz: Jonas Bauer accepted 'Read the paper' on Sat 19 Dec, 10:00.",
    );
  });
});

if (!process.env.DATABASE_URL) {
  try {
    process.loadEnvFile(".env");
  } catch {
    // no .env file: the database test is skipped
  }
}
const url = process.env.DATABASE_URL;
const db = url ? postgres(url, { max: 1, onnotice: () => {} }) : undefined;
after(() => db?.end({ timeout: 1 }));

describe("accept in PostgreSQL", { skip: !db && "DATABASE_URL is not set" }, () => {
  test("a saved accept returns the SMS text; a failed accept returns none", async () => {
    class Rollback extends Error {}
    try {
      await db!.begin(async (sql: Sql) => {
        const [{ id: petra }] = await sql<{ id: number }[]>`
          SELECT id::int AS id FROM users WHERE email = 'petra.lang@example.com'`;
        const [r] = await sql<{ id: number; title: string; starts_at: Date }[]>`
          INSERT INTO visit_requests (care_recipient_id, title, activity_id, starts_at, duration_minutes,
                                      meeting_address, status)
          SELECT cr.id, 'SMS test visit', a.id, date_trunc('hour', now()) + interval '40 days', 60, 'Teststrasse 1', 'open'
          FROM care_recipients cr, activities a
          WHERE cr.city_id = (SELECT city_id FROM volunteers WHERE user_id = ${petra}) AND a.name = 'Music'
          LIMIT 1
          RETURNING id::int AS id, title, starts_at`;
        const result = await volunteerAction(sql, petra, "accept", { id: r.id });
        // For the relative who created the request, else the first linked relative by name
        const [{ relative }] = await sql<{ relative: string }[]>`
          SELECT u.full_name AS relative FROM visit_requests r
          JOIN care_recipient_relatives crr ON crr.care_recipient_id = r.care_recipient_id
          JOIN users u ON u.id = crr.relative_id
          WHERE r.id = ${r.id} ORDER BY u.full_name LIMIT 1`;
        assert.equal(result?.sms, acceptedText(relative, "Petra Lang", "SMS test visit", r.starts_at));
        assert.match(result!.sms!, new RegExp(`^For ${relative}: Petra Lang accepted`));
        const [saved] = await sql`SELECT status, volunteer_id::int AS v FROM visit_requests WHERE id = ${r.id}`;
        assert.deepEqual({ ...saved }, { status: "confirmed", v: petra });
        // Taken already: an error, so the route never sends an SMS
        await assert.rejects(volunteerAction(sql, petra, "accept", { id: r.id }), /no longer available/);
        throw new Rollback();
      });
    } catch (e) {
      if (!(e instanceof Rollback)) throw e;
    }
  });
});
