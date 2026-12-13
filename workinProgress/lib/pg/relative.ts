// Everything a signed-in relative (his role "family") sees and does, in PostgreSQL.
//
// A relative is a row in `users` (role 'relative', approved at once) + `relatives`.
// Their people are care_recipients linked through care_recipient_relatives.
import { z } from "zod";
import { Validation } from "../service";
import {
  preferredAges,
  preferredGenders,
  relationships,
  type DurationResult,
  type Member,
  type Relationship,
  type View,
  type Visit,
} from "../model";
import { makePasswordHash, verifyPassword } from "./password";
import {
  birthYear,
  capitalize,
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
  recipientIdOf,
  recipientKey,
  short,
  skillList,
  splitName,
  tel,
  toVisitStatus,
  visitId,
  type ActionResult,
  type Sql,
} from "./common";

// ---------- form rules ----------

/** Sign-up and Account fields of a relative. users has no city column, so there is none here. */
const accountDetails = z.object({
  first: short,
  last: short,
  email,
  phone: tel, // users.phone is NOT NULL
});

/** Person with dementia: care_recipients + the relationship in care_recipient_relatives. */
const personDetails = z.object({
  first: short,
  last: short,
  birthYear: birthYear("Enter the birth year."),
  city: short,
  relationship: oneOf(relationships, "Choose how you are related."),
  contact: short, // emergency_name
  phone: tel, // emergency_phone
  about: note,
  routine: note, // daily_routine
  help: note, // what_helps
  avoid: note, // triggers
  interests: note, // topics_enjoyed
  mustKnow: note, // must_know
  preferredGender: oneOf(preferredGenders, "Choose a preferred volunteer gender.").default("any"),
  preferredAge: oneOf(preferredAges, "Choose a preferred volunteer age.").default("any"),
});
type PersonDetails = z.infer<typeof personDetails>;

/** A visit request ("Publish a visit request"). The city comes from the person. */
const requestDetails = z.object({
  recipient: short,
  title: short,
  activity: short, // activities.name
  description: note,
  skills: skillList,
  start: z.number({ invalid_type_error: "Choose a date and time." }).int().positive(),
  minutes: z.number().int().min(1, "Enter a duration.").max(1440),
  address: short, // meeting_address: the full address
});

// ---------- sign-up ----------

/**
 * Creates a relative (approved at once) and, from sign-up step 3, optionally their first person.
 * Returns the users.id and whether POST /embed should run (a new person has no embedding yet).
 */
export async function registerRelative(
  sql: Sql,
  b: Record<string, unknown>,
): Promise<{ userId: number; embed: boolean }> {
  const fields = accountDetails.parse(b);
  const secret = password.parse(b.password);
  if (b.agree !== true) throw new Validation("Read and accept the privacy notice.");
  await checkEmailFree(sql, fields.email);
  const [user] = await sql<{ id: number }[]>`
    INSERT INTO users (role, full_name, email, phone, password_hash, consent_at, account_status)
    VALUES ('relative', ${fullNameOf(fields)}, ${fields.email}, ${fields.phone},
            ${await makePasswordHash(secret)}, now(), 'approved')
    RETURNING id::int AS id`;
  await sql`INSERT INTO relatives (user_id) VALUES (${user.id})`;
  if (!b.person) return { userId: user.id, embed: false };
  const saved = await savePerson(sql, user.id, personDetails.parse(b.person));
  return { userId: user.id, embed: !!saved.embed };
}

// ---------- reading: the whole view of one relative ----------

type VisitRow = {
  id: number;
  care_recipient_id: number;
  title: string;
  description: string | null;
  starts_at: Date;
  duration_minutes: number;
  meeting_address: string;
  status: string;
  decline_reason: string | null;
  volunteer_id: number | null;
  city: string;
  skills: string[];
  impression: string | null;
  duration_result: DurationResult | null;
  report_notes: string | null;
  report_at: Date | null;
};

export async function relativeView(
  sql: Sql,
  userId: number,
  base: Pick<View, "office">,
): Promise<View | undefined> {
  const [u] = await sql<
    { id: number; full_name: string; email: string; phone: string; created_at: Date }[]
  >`
    SELECT u.id::int AS id, u.full_name, u.email, u.phone, u.created_at
    FROM users u JOIN relatives r ON r.user_id = u.id
    WHERE u.id = ${userId} AND u.role = 'relative'`;
  if (!u) return undefined;
  const [first, last] = splitName(u.full_name);
  const me: Member = {
    id: memberId(u.id),
    role: "family",
    joined: u.created_at.getTime(),
    status: "approved", // relatives are approved automatically
    email: u.email,
    phone: u.phone,
    area: "",
    skills: "",
    first,
    last,
  };

  // Their people and how they are related to each one
  const links = await sql<{ id: number; relationship: Relationship }[]>`
    SELECT care_recipient_id::int AS id, relationship
    FROM care_recipient_relatives WHERE relative_id = ${userId}`;
  const people = (await readRecipients(sql, links.map((l) => l.id))).map((p) => ({
    ...p,
    owner: me.id,
    relationship: links.find((l) => recipientKey(l.id) === p.id)?.relationship,
  }));

  // All requests for their people, with the report and the manager's decline reason
  const rows = links.length
    ? await sql<VisitRow[]>`
        SELECT r.id::int AS id, r.care_recipient_id::int AS care_recipient_id, r.title, r.description,
               r.starts_at, r.duration_minutes, r.meeting_address, r.status, r.decline_reason,
               r.volunteer_id::int AS volunteer_id, c.name AS city,
               COALESCE((SELECT array_agg(s.name ORDER BY s.name)
                         FROM visit_request_skills rs JOIN skills s ON s.id = rs.skill_id
                         WHERE rs.visit_request_id = r.id), '{}') AS skills,
               rep.impression, rep.duration_result, rep.notes AS report_notes,
               rep.created_at AS report_at
        FROM visit_requests r
        JOIN care_recipients cr ON cr.id = r.care_recipient_id
        JOIN cities c ON c.id = cr.city_id
        LEFT JOIN visit_reports rep ON rep.visit_request_id = r.id
        WHERE r.care_recipient_id IN ${sql(links.map((l) => l.id))}
        ORDER BY r.starts_at`
    : [];
  const visits: Visit[] = rows.map((r) => ({
    id: String(r.id),
    recipient: recipientKey(r.care_recipient_id),
    title: r.title,
    description: r.description ?? "",
    skills: r.skills.join(", "),
    start: r.starts_at.getTime(),
    minutes: r.duration_minutes,
    area: r.city,
    address: r.meeting_address,
    status: toVisitStatus(r.status),
    volunteer: r.volunteer_id ? memberId(r.volunteer_id) : "",
    offers: [],
    previous: [],
    reason: r.status === "declined" ? (r.decline_reason ?? "") : "",
    handover: "",
    report: r.impression
      ? {
          impression: capitalize(r.impression),
          duration: r.duration_result ?? undefined,
          notes: r.report_notes ?? "",
          feedback: "",
          submitted: r.report_at?.getTime() ?? 0,
        }
      : undefined,
  }));

  // Names of the volunteers of these visits (only the name, as in his D1 view)
  const volunteerIds = [...new Set(rows.flatMap((r) => (r.volunteer_id ? [r.volunteer_id] : [])))];
  const volunteers = volunteerIds.length
    ? await sql<{ id: number; full_name: string }[]>`
        SELECT id::int AS id, full_name FROM users WHERE id IN ${sql(volunteerIds)}`
    : [];
  const members: Member[] = volunteers.map((v) => {
    const [vFirst, vLast] = splitName(v.full_name);
    return {
      id: memberId(v.id),
      role: "volunteer",
      joined: 0,
      status: "approved",
      email: "",
      phone: "",
      area: "",
      skills: "",
      first: vFirst,
      last: vLast,
    };
  });

  return {
    me,
    people,
    visits,
    members,
    guides: await readGuides(sql),
    messages: [],
    office: base.office,
    options: await readOptions(sql),
  };
}

// ---------- writing: the relative's actions ----------

export async function relativeAction(
  sql: Sql,
  userId: number,
  action: string,
  b: Record<string, unknown>,
): Promise<ActionResult | void> {
  const [me] = await sql<{ password_hash: string }[]>`
    SELECT password_hash FROM users WHERE id = ${userId} AND role = 'relative'`;
  if (!me) throw new Validation("Sign in to continue.");

  switch (action) {
    case "settings": {
      const f = accountDetails.parse(b);
      await checkEmailFree(sql, f.email, userId);
      await sql`
        UPDATE users SET full_name = ${fullNameOf(f)}, email = ${f.email}, phone = ${f.phone}
        WHERE id = ${userId}`;
      return;
    }
    case "password": {
      const ok = await verifyPassword(me.password_hash, z.string().max(128).parse(b.current));
      if (!ok) throw new Validation("Your current password is incorrect.");
      await sql`UPDATE users SET password_hash = ${await makePasswordHash(password.parse(b.password))}
                WHERE id = ${userId}`;
      return;
    }
    case "person": {
      const id = b.id ? await ownRecipient(sql, userId, b.id) : undefined;
      return savePerson(sql, userId, personDetails.parse(b), id);
    }
    case "publish":
      return publishRequest(sql, userId, requestDetails.parse(b));
    case "cancel":
      return cancelRequest(sql, userId, visitId.parse(b.id));
    case "feedback":
      throw new Validation("Reports can only be read.");
    case "newCode":
      throw new Validation("Recovery codes are not used for this account.");
    case "delete":
      throw new Validation("To delete your account, please contact a manager.");
    default:
      throw new Validation("You don’t have access to this action.");
  }
}

/** The care_recipients.id of one of this relative's people, or an error. */
async function ownRecipient(sql: Sql, userId: number, key: unknown): Promise<number> {
  const id = recipientIdOf(key);
  const [link] = id
    ? await sql`SELECT 1 FROM care_recipient_relatives
                WHERE care_recipient_id = ${id} AND relative_id = ${userId}`
    : [];
  if (!id || !link) throw new Validation("You don’t have access to this action.");
  return id;
}

/**
 * Adds a person or saves their profile. The interests embedding is set to NULL only when
 * topics_enjoyed really changed; a new person starts with NULL. embed: true while it is empty.
 */
async function savePerson(
  sql: Sql,
  userId: number,
  p: PersonDetails,
  id?: number,
): Promise<ActionResult> {
  const cityId = await findCity(sql, p.city);
  const values = {
    full_name: fullNameOf(p),
    birth_year: p.birthYear,
    city_id: cityId,
    about: p.about || null,
    daily_routine: p.routine || null,
    what_helps: p.help || null,
    triggers: p.avoid || null,
    topics_enjoyed: p.interests || null,
    must_know: p.mustKnow || null,
    preferred_volunteer_gender: p.preferredGender,
    preferred_volunteer_age: p.preferredAge,
    emergency_name: p.contact,
    emergency_phone: p.phone,
  };
  let personId = id;
  if (personId) {
    // `topics_enjoyed` on the right side of CASE is the OLD value.
    await sql`
      UPDATE care_recipients SET ${sql(values)},
        interests_embedding = CASE WHEN topics_enjoyed IS DISTINCT FROM ${values.topics_enjoyed}
                                   THEN NULL ELSE interests_embedding END
      WHERE id = ${personId}`;
    await sql`
      UPDATE care_recipient_relatives SET relationship = ${p.relationship}
      WHERE care_recipient_id = ${personId} AND relative_id = ${userId}`;
  } else {
    const [row] = await sql<{ id: number }[]>`
      INSERT INTO care_recipients ${sql(values)} RETURNING id::int AS id`;
    personId = row.id;
    await sql`
      INSERT INTO care_recipient_relatives (care_recipient_id, relative_id, relationship)
      VALUES (${personId}, ${userId}, ${p.relationship})`;
  }
  const [{ empty }] = await sql<{ empty: boolean }[]>`
    SELECT interests_embedding IS NULL AS empty FROM care_recipients WHERE id = ${personId}`;
  return { target: recipientKey(personId), embed: empty };
}

const ACTIVE = ["pending_approval", "open", "confirmed", "rescheduled"];

/**
 * Publishes a request with status 'pending_approval'.
 * F10: at most one request per day (Vienna time) per person; the unique index
 * one_visit_per_day_per_recipient is the safety net, the check here gives a clear message.
 */
async function publishRequest(
  sql: Sql,
  userId: number,
  r: z.infer<typeof requestDetails>,
): Promise<ActionResult> {
  const recipientId = await ownRecipient(sql, userId, r.recipient);
  if (r.start <= Date.now()) throw new Validation("Choose a date and time in the future.");
  const start = new Date(r.start);
  const [activity] = await sql<{ id: number }[]>`SELECT id FROM activities WHERE name = ${r.activity}`;
  if (!activity) throw new Validation("Choose an activity.");
  const [sameDay] = await sql<{ title: string; full_name: string }[]>`
    SELECT vr.title, cr.full_name
    FROM visit_requests vr JOIN care_recipients cr ON cr.id = vr.care_recipient_id
    WHERE vr.care_recipient_id = ${recipientId} AND vr.status IN ${sql(ACTIVE)}
      AND (vr.starts_at AT TIME ZONE 'Europe/Vienna')::date
        = (${start}::timestamptz AT TIME ZONE 'Europe/Vienna')::date`;
  if (sameDay) throw sameDayError(sameDay.full_name, sameDay.title);
  const [row] = await sql<{ id: number }[]>`
    INSERT INTO visit_requests (care_recipient_id, created_by, title, activity_id, description,
                                starts_at, duration_minutes, meeting_address, status)
    VALUES (${recipientId}, ${userId}, ${r.title}, ${activity.id}, ${r.description || null},
            ${start}, ${r.minutes}, ${r.address}, 'pending_approval')
    RETURNING id::int AS id`;
  if (r.skills.length)
    await sql`
      INSERT INTO visit_request_skills (visit_request_id, skill_id)
      SELECT ${row.id}, id FROM skills WHERE name IN ${sql(r.skills)}`;
  return { target: String(row.id) };
}

export const sameDayError = (name: string, title: string) =>
  new Validation(
    `${name} already has a visit on this day (“${title}”). Only one visit per day is possible, please choose another date.`,
  );

/** A relative cancels one of their own future requests: status 'cancelled'. */
async function cancelRequest(sql: Sql, userId: number, id: number) {
  const done = await sql`
    UPDATE visit_requests SET status = 'cancelled'
    WHERE id = ${id} AND status IN ${sql(ACTIVE)} AND starts_at > now()
      AND care_recipient_id IN (SELECT care_recipient_id FROM care_recipient_relatives
                                WHERE relative_id = ${userId})
    RETURNING id`;
  if (!done.length) throw new Validation("This visit can no longer be cancelled.");
}
