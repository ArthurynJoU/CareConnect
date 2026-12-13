// Everything a signed-in volunteer sees and does, read from and written to PostgreSQL.
//
// A volunteer is a row in `users` + `volunteers`; the app gives them the id "pg:<users.id>".
// Shared parts (ids, form rules, login, helpers) are in ./common.ts.
import { z } from "zod";
import {
  durationResults,
  genders,
  impressions,
  type Gender,
  type DurationResult,
  type Member,
  type View,
  type Visit,
} from "../model";
import { makePasswordHash, verifyPassword } from "./password";
import { acceptedText, volunteerCannotComeText } from "./sms";
import {
  birthYear,
  capitalize,
  familyContact,
  checkEmailFree,
  email,
  findCity,
  fullNameOf,
  memberId,
  note,
  oneOf,
  password,
  readGuides,
  readOptions,
  readRecipients,
  recipientKey,
  short,
  skillList,
  splitName,
  tel,
  toVisitStatus,
  visitId,
  type ActionResult,
  type Sql,
  Validation,
} from "./common";
import { deleteAccount } from "./account";

export { memberId, userIdOf, type Sql } from "./common";
type Status = "approved" | "pending" | "declined";

const reason = z
  .string({ required_error: "Write a reason.", invalid_type_error: "Write a reason." })
  .trim()
  .min(1, "Write a reason.")
  .max(2500);

/** Sign-up and Account fields of a volunteer (users + volunteers + volunteer_skills). */
const volunteerDetails = z.object({
  first: short,
  last: short,
  email,
  phone: tel, // users.phone is NOT NULL, so it is required here
  city: short,
  gender: oneOf(genders, "Choose a gender."),
  birthYear: birthYear("Enter your birth year."),
  skills: skillList,
  interests: note,
  motivation: note,
});
type Details = z.infer<typeof volunteerDetails>;

// ---------- sign-up ----------

/** Creates a volunteer account. It stays 'pending' until a manager approves it. */
export async function registerVolunteer(sql: Sql, b: Record<string, unknown>): Promise<number> {
  const fields = volunteerDetails.parse(b);
  const secret = password.parse(b.password);
  if (b.agree !== true) throw new Validation("Read and accept the privacy notice.");
  const cityId = await findCity(sql, fields.city);
  await checkEmailFree(sql, fields.email);
  const [user] = await sql<{ id: number }[]>`
    INSERT INTO users (role, full_name, email, phone, password_hash, consent_at, account_status)
    VALUES ('volunteer', ${fullNameOf(fields)}, ${fields.email}, ${fields.phone},
            ${await makePasswordHash(secret)}, now(), 'pending')
    RETURNING id::int AS id`;
  await sql`
    INSERT INTO volunteers (user_id, city_id, gender, birth_year, interests, motivation)
    VALUES (${user.id}, ${cityId}, ${fields.gender}, ${fields.birthYear},
            ${fields.interests || null}, ${fields.motivation || null})`;
  await saveSkills(sql, user.id, fields.skills);
  return user.id; // new row: its embeddings are empty, the route calls POST /embed
}

// ---------- reading: the whole view of one volunteer ----------

type VisitRow = {
  id: number;
  title: string;
  description: string | null;
  starts_at: Date;
  duration_minutes: number;
  meeting_address: string;
  status: string;
  volunteer_id: number | null;
  previous_volunteer_id: number | null;
  care_recipient_id: number;
  city: string;
  skills: string[];
  suggested: boolean;
  suggestion_note: string | null;
  impression: string | null;
  duration_result: DurationResult | null;
  report_notes: string | null;
  report_at: Date | null;
};

/**
 * Builds the `View` object his pages use, so they work unchanged.
 * `base` gives the parts that are not volunteer data (the office details).
 */
export async function volunteerView(
  sql: Sql,
  userId: number,
  base: Pick<View, "office">,
): Promise<View | undefined> {
  const me = await readMember(sql, userId);
  if (!me) return undefined;
  const id = me.id;

  // Requests this volunteer may see:
  //  - every open or rescheduled request in the future (task feed, all cities),
  //  - their own visits (any status), with the report if there is one,
  //  - requests they lost because the time changed (previous_volunteer_id).
  // A suggestion counts while the request needs a volunteer and they have not declined it.
  const rows = await sql<VisitRow[]>`
    SELECT r.id::int AS id, r.title, r.description, r.starts_at, r.duration_minutes,
           r.meeting_address, r.status, r.volunteer_id::int AS volunteer_id,
           r.previous_volunteer_id::int AS previous_volunteer_id,
           r.care_recipient_id::int AS care_recipient_id, c.name AS city,
           COALESCE((SELECT array_agg(s.name ORDER BY s.name)
                     FROM visit_request_skills rs JOIN skills s ON s.id = rs.skill_id
                     WHERE rs.visit_request_id = r.id), '{}') AS skills,
           (sg.id IS NOT NULL AND r.status IN ('open', 'rescheduled')
             AND NOT EXISTS (SELECT 1 FROM visit_declines d
                             WHERE d.visit_request_id = r.id AND d.volunteer_id = ${userId}
                               AND d.declined_at >= sg.created_at)) AS suggested,
           sg.note AS suggestion_note,
           rep.impression, rep.duration_result, rep.notes AS report_notes, rep.created_at AS report_at
    FROM visit_requests r
    JOIN care_recipients cr ON cr.id = r.care_recipient_id
    JOIN cities c ON c.id = cr.city_id
    LEFT JOIN visit_suggestions sg ON sg.visit_request_id = r.id AND sg.volunteer_id = ${userId}
    LEFT JOIN visit_reports rep ON rep.visit_request_id = r.id AND r.volunteer_id = ${userId}
    WHERE r.volunteer_id = ${userId}
       OR (r.previous_volunteer_id = ${userId} AND r.status = 'rescheduled')
       OR (r.status IN ('open', 'rescheduled') AND r.starts_at > now())
    ORDER BY r.starts_at`;

  const visits: Visit[] = rows.map((r) => {
    const mine = r.volunteer_id === userId;
    // Profile (name, notes, emergency contact) only after acceptance, as in his app.
    const active = mine && r.status === "confirmed";
    return {
      id: String(r.id),
      recipient: active ? recipientKey(r.care_recipient_id) : "",
      title: r.title,
      description: r.description ?? "",
      skills: r.skills.join(", "),
      start: r.starts_at.getTime(),
      minutes: r.duration_minutes,
      area: r.city,
      address: r.meeting_address, // decided: full address is visible before Accept
      status: toVisitStatus(r.status),
      volunteer: mine ? id : "",
      offers: r.suggested ? [id] : [],
      previous: r.previous_volunteer_id === userId ? [id] : [],
      reason: "",
      note: r.suggested ? (r.suggestion_note ?? "") : "",
      report:
        mine && r.impression
          ? {
              impression: capitalize(r.impression),
              duration: r.duration_result ?? undefined,
              notes: r.report_notes ?? "",
              feedback: "",
              submitted: r.report_at?.getTime() ?? 0,
            }
          : undefined,
    };
  });

  const recipientIds = rows
    .filter((r) => r.volunteer_id === userId && r.status === "confirmed")
    .map((r) => r.care_recipient_id);
  const people = recipientIds.length ? await readRecipients(sql, recipientIds) : [];

  return {
    me,
    people,
    visits,
    members: [],
    guides: await readGuides(sql),
    office: base.office,
    options: await readOptions(sql),
  };
}

async function readMember(sql: Sql, userId: number): Promise<Member | undefined> {
  const [u] = await sql<
    {
      id: number;
      full_name: string;
      email: string;
      phone: string;
      account_status: Status;
      created_at: Date;
      city: string;
      gender: Gender;
      birth_year: number;
      interests: string | null;
      motivation: string | null;
      skills: string[];
      hours: string;
    }[]
  >`
    SELECT u.id::int AS id, u.full_name, u.email, u.phone, u.account_status, u.created_at,
           c.name AS city, v.gender, v.birth_year, v.interests, v.motivation,
           COALESCE((SELECT array_agg(s.name ORDER BY s.name)
                     FROM volunteer_skills vs JOIN skills s ON s.id = vs.skill_id
                     WHERE vs.volunteer_id = u.id), '{}') AS skills,
           COALESCE(st.hours_counted, 0)::text AS hours
    FROM users u
    JOIN volunteers v ON v.user_id = u.id
    JOIN cities c ON c.id = v.city_id
    LEFT JOIN volunteer_stats st ON st.volunteer_id = u.id
    WHERE u.id = ${userId} AND u.role = 'volunteer'`;
  if (!u) return undefined;
  const [first, last] = splitName(u.full_name);
  return {
    id: memberId(u.id),
    role: "volunteer",
    joined: u.created_at.getTime(),
    status: u.account_status,
    email: u.email,
    phone: u.phone,
    area: u.city,
    skills: u.skills.join(", "),
    first,
    last,
    city: u.city,
    gender: u.gender,
    birthYear: u.birth_year,
    skillList: u.skills,
    interests: u.interests ?? "",
    motivation: u.motivation ?? "",
    hours: Number(Number(u.hours).toFixed(2)), // volunteer_stats.hours_counted
  };
}

// ---------- writing: the volunteer's actions ----------

/**
 * Runs one action of a signed-in volunteer. Names match his `act()` actions so his pages can
 * call them unchanged. Throws a Validation error with a message for the user when it is refused.
 */
export async function volunteerAction(
  sql: Sql,
  userId: number,
  action: string,
  b: Record<string, unknown>,
): Promise<ActionResult | void> {
  const [me] = await sql<{ status: Status; password_hash: string }[]>`
    SELECT account_status AS status, password_hash FROM users
    WHERE id = ${userId} AND role = 'volunteer'`;
  if (!me) throw new Validation("Sign in to continue.");

  switch (action) {
    case "settings":
      return saveSettings(sql, userId, volunteerDetails.parse(b));
    case "password": {
      const ok = await verifyPassword(me.password_hash, z.string().max(128).parse(b.current));
      if (!ok) throw new Validation("Your current password is incorrect.");
      await sql`UPDATE users SET password_hash = ${await makePasswordHash(password.parse(b.password))}
                WHERE id = ${userId}`;
      return;
    }
    case "accept":
      if (me.status !== "approved")
        throw new Validation("Account approval required to accept visits.");
      return acceptVisit(sql, userId, visitId.parse(b.id));
    // One flow for both: "decline" a suggestion, "cancel" a visit already taken.
    case "decline":
    case "cancel":
      return declineVisit(sql, userId, visitId.parse(b.id), reason.parse(b.reason));
    case "report":
      return reportVisit(sql, userId, visitId.parse(b.id), b);
    case "newCode":
      throw new Validation("Recovery codes are not used for this account.");
    case "delete":
      return deleteAccount(sql, userId, b);
    default:
      throw new Validation("You don’t have access to this action.");
  }
}

/**
 * Account page. An embedding is set to NULL only when its text really changed:
 * interests -> interests_embedding; skills or motivation -> help_embedding.
 * Returns embed: true while any of the two is empty, so the route calls POST /embed.
 */
async function saveSettings(sql: Sql, userId: number, f: Details): Promise<ActionResult> {
  const cityId = await findCity(sql, f.city);
  await checkEmailFree(sql, f.email, userId);
  const before = await skillsOf(sql, userId);
  const skillsChanged =
    [...new Set(f.skills)].sort().join("\n") !== before.join("\n");
  await sql`
    UPDATE users SET full_name = ${fullNameOf(f)}, email = ${f.email}, phone = ${f.phone}
    WHERE id = ${userId}`;
  // In an UPDATE, `interests` and `motivation` on the right side are the OLD values.
  await sql`
    UPDATE volunteers
    SET city_id = ${cityId}, gender = ${f.gender}, birth_year = ${f.birthYear},
        interests = ${f.interests || null}, motivation = ${f.motivation || null},
        interests_embedding = CASE WHEN interests IS DISTINCT FROM ${f.interests || null}
                                   THEN NULL ELSE interests_embedding END,
        help_embedding = CASE WHEN ${skillsChanged} OR motivation IS DISTINCT FROM ${f.motivation || null}
                              THEN NULL ELSE help_embedding END
    WHERE user_id = ${userId}`;
  if (skillsChanged) await saveSkills(sql, userId, f.skills);
  const [{ empty }] = await sql<{ empty: boolean }[]>`
    SELECT interests_embedding IS NULL OR help_embedding IS NULL AS empty
    FROM volunteers WHERE user_id = ${userId}`;
  return { embed: empty };
}

async function skillsOf(sql: Sql, userId: number): Promise<string[]> {
  const rows = await sql<{ name: string }[]>`
    SELECT s.name FROM volunteer_skills vs JOIN skills s ON s.id = vs.skill_id
    WHERE vs.volunteer_id = ${userId} ORDER BY s.name`;
  return rows.map((r) => r.name).sort();
}

/**
 * Accept: the request must still need a volunteer (open or rescheduled) and be in the future.
 * F10: at most one confirmed visit per day (Vienna time) per volunteer. The database also has a
 * unique index for this (one_visit_per_day_per_volunteer); the check here gives a clear message.
 */
async function acceptVisit(sql: Sql, userId: number, id: number): Promise<ActionResult | undefined> {
  const [sameDay] = await sql<{ title: string }[]>`
    SELECT other.title
    FROM visit_requests r
    JOIN visit_requests other
      ON other.volunteer_id = ${userId} AND other.status = 'confirmed' AND other.id <> r.id
     AND (other.starts_at AT TIME ZONE 'Europe/Vienna')::date
       = (r.starts_at AT TIME ZONE 'Europe/Vienna')::date
    WHERE r.id = ${id}`;
  if (sameDay)
    throw new Validation(
      `You already have a visit on this day (“${sameDay.title}”). You can accept one visit per day.`,
    );
  const [taken] = await sql<{ title: string; starts_at: Date; name: string }[]>`
    UPDATE visit_requests r SET status = 'confirmed', volunteer_id = ${userId}
    FROM users u
    WHERE r.id = ${id} AND r.status IN ('open', 'rescheduled') AND r.starts_at > now()
      AND u.id = ${userId}
    RETURNING r.title, r.starts_at, u.full_name AS name`;
  if (!taken) throw new Validation("This visit is no longer available.");
  // The route sends this SMS after the commit (only to SMS_TO from .env), for the family.
  const relative = await familyContact(sql, id);
  return relative ? { sms: acceptedText(relative, taken.name, taken.title, taken.starts_at) } : undefined;
}

/**
 * Decline with a reason (visit_declines):
 *  - a visit this volunteer already took goes back to 'open' without a volunteer,
 *    so everyone can take it again;
 *  - a suggestion just stops being suggested; the request stays open for others.
 */
async function declineVisit(
  sql: Sql,
  userId: number,
  id: number,
  why: string,
): Promise<ActionResult | undefined> {
  const freed = await sql<{ title: string; starts_at: Date }[]>`
    UPDATE visit_requests SET status = 'open', volunteer_id = NULL
    WHERE id = ${id} AND volunteer_id = ${userId} AND status = 'confirmed' AND starts_at > now()
    RETURNING title, starts_at`;
  if (!freed.length) {
    const [suggestion] = await sql`
      SELECT sg.id FROM visit_suggestions sg JOIN visit_requests r ON r.id = sg.visit_request_id
      WHERE sg.visit_request_id = ${id} AND sg.volunteer_id = ${userId}
        AND r.status IN ('open', 'rescheduled')`;
    if (!suggestion) throw new Validation("This visit can no longer be declined.");
  }
  await sql`
    INSERT INTO visit_declines (visit_request_id, volunteer_id, reason)
    VALUES (${id}, ${userId}, ${why})`;
  if (!freed.length) return;
  // The volunteer had confirmed: the family gets an SMS (sent by the route after the commit).
  const relative = await familyContact(sql, id);
  const [me] = await sql<{ full_name: string }[]>`SELECT full_name FROM users WHERE id = ${userId}`;
  if (relative)
    return { sms: volunteerCannotComeText(relative, me.full_name, freed[0].title, freed[0].starts_at) };
}

/** Report after the visit: one per visit (visit_reports), and the visit becomes 'completed'. */
async function reportVisit(sql: Sql, userId: number, id: number, b: Record<string, unknown>) {
  const input = z
    .object({
      impression: z.enum(impressions, { errorMap: () => ({ message: "Choose how the visit went." }) }),
      duration: z.enum(Object.keys(durationResults) as [DurationResult, ...DurationResult[]], {
        errorMap: () => ({ message: "Choose how long the visit was." }),
      }),
      notes: note,
    })
    .parse(b);
  const done = await sql`
    UPDATE visit_requests SET status = 'completed'
    WHERE id = ${id} AND volunteer_id = ${userId} AND status = 'confirmed'
      AND starts_at + duration_minutes * interval '1 minute' <= now()
    RETURNING id`;
  if (!done.length) throw new Validation("You can submit a report after the visit.");
  await sql`
    INSERT INTO visit_reports (visit_request_id, impression, duration_result, notes)
    VALUES (${id}, ${input.impression.toLowerCase()}, ${input.duration}, ${input.notes || null})`;
}

// ---------- small helpers ----------

/** Makes volunteer_skills match the chosen names (unknown names are ignored). */
async function saveSkills(sql: Sql, userId: number, names: string[]) {
  await sql`DELETE FROM volunteer_skills WHERE volunteer_id = ${userId}`;
  if (!names.length) return;
  await sql`
    INSERT INTO volunteer_skills (volunteer_id, skill_id)
    SELECT ${userId}, id FROM skills WHERE name IN ${sql(names)}`;
}
