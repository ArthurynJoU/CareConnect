// Everything a signed-in manager sees and does, in PostgreSQL.
//
// A manager is a row in `users` (role 'manager') + `managers`. They see only accounts, requests
// and recipient profiles from THEIR OWN cities (manager_cities). Pending managers have no city
// yet: only managers with can_approve_managers see them, and approving one assigns cities.
import { z } from "zod";
import {
  type DurationResult,
  type Gender,
  type Member,
  type Recommendations,
  type View,
  type Visit,
} from "../model";
import { makePasswordHash, verifyPassword } from "./password";
import {
  accountDetails,
  capitalize,
  checkEmailFree,
  fullNameOf,
  memberId,
  note,
  password,
  readGuides,
  readOptions,
  readRecipients,
  recipientKey,
  short,
  splitName,
  toVisitStatus,
  userIdOf,
  visitId,
  type ActionResult,
  type Sql,
  Validation,
} from "./common";
import { deleteAccount } from "./account";
import { fetchRecommendations } from "./recommender";

type Status = "approved" | "pending" | "declined";

const reason = (message: string) =>
  z.string({ required_error: message, invalid_type_error: message }).trim().min(1, message).max(2500);

// ---------- sign-up ----------

/** Creates a manager. Nobody is approved automatically: a manager who may approve managers must. */
export async function registerManager(sql: Sql, b: Record<string, unknown>): Promise<number> {
  const fields = accountDetails.parse(b);
  const secret = password.parse(b.password);
  if (b.agree !== true) throw new Validation("Read and accept the privacy notice.");
  await checkEmailFree(sql, fields.email);
  const [user] = await sql<{ id: number }[]>`
    INSERT INTO users (role, full_name, email, phone, password_hash, consent_at, account_status)
    VALUES ('manager', ${fullNameOf(fields)}, ${fields.email}, ${fields.phone},
            ${await makePasswordHash(secret)}, now(), 'pending')
    RETURNING id::int AS id`;
  await sql`INSERT INTO managers (user_id) VALUES (${user.id})`;
  return user.id;
}

// ---------- who is this manager ----------

type Me = {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  status: Status;
  created_at: Date;
  can_approve: boolean;
  password_hash: string;
  city_ids: number[];
  cities: string[];
};

async function readMe(sql: Sql, userId: number): Promise<Me | undefined> {
  const [me] = await sql<Me[]>`
    SELECT u.id::int AS id, u.full_name, u.email, u.phone, u.account_status AS status, u.created_at,
           m.can_approve_managers AS can_approve, u.password_hash,
           COALESCE(array_agg(c.id ORDER BY c.name) FILTER (WHERE c.id IS NOT NULL), '{}') AS city_ids,
           COALESCE(array_agg(c.name ORDER BY c.name) FILTER (WHERE c.id IS NOT NULL), '{}') AS cities
    FROM users u
    JOIN managers m ON m.user_id = u.id
    LEFT JOIN manager_cities mc ON mc.manager_id = m.user_id
    LEFT JOIN cities c ON c.id = mc.city_id
    WHERE u.id = ${userId} AND u.role = 'manager'
    GROUP BY u.id, m.can_approve_managers`;
  return me;
}

// ---------- reading: the whole view of one manager ----------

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
  previous_volunteer_id: number | null;
  city: string;
  skills: string[];
  offers: number[];
  impression: string | null;
  duration_result: DurationResult | null;
  report_notes: string | null;
  report_at: Date | null;
};

type VolunteerRow = {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  status: Status;
  created_at: Date;
  city: string;
  gender: Gender;
  birth_year: number;
  interests: string | null;
  motivation: string | null;
  skills: string[];
  completed: number;
};

export async function managerView(
  sql: Sql,
  userId: number,
  base: Pick<View, "office">,
): Promise<View | undefined> {
  const me = await readMe(sql, userId);
  if (!me) return undefined;
  const [first, last] = splitName(me.full_name);
  const member: Member = {
    id: memberId(me.id),
    role: "manager",
    joined: me.created_at.getTime(),
    status: me.status,
    email: me.email,
    phone: me.phone,
    area: me.cities.join(", "),
    skills: "",
    first,
    last,
    cities: me.cities,
    canApproveManagers: me.can_approve,
  };
  const common = { guides: await readGuides(sql), options: await readOptions(sql) };
  const empty = { me: member, people: [], visits: [], members: [], office: base.office };
  // A pending or declined manager sees only the "waiting for approval" page.
  if (me.status !== "approved") return { ...empty, ...common };

  const cityIds = me.city_ids.length ? me.city_ids : [0];

  // Recipient profiles in their cities
  const recipientRows = await sql<{ id: number }[]>`
    SELECT id::int AS id FROM care_recipients WHERE city_id IN ${sql(cityIds)}`;
  const people = await readRecipients(sql, recipientRows.map((r) => r.id));

  // All requests for those people. offers = active suggestions (request still needs a volunteer
  // and the volunteer has not declined since).
  const rows = await sql<VisitRow[]>`
    SELECT r.id::int AS id, r.care_recipient_id::int AS care_recipient_id, r.title, r.description,
           r.starts_at, r.duration_minutes, r.meeting_address, r.status, r.decline_reason,
           r.volunteer_id::int AS volunteer_id, r.previous_volunteer_id::int AS previous_volunteer_id,
           c.name AS city,
           COALESCE((SELECT array_agg(s.name ORDER BY s.name)
                     FROM visit_request_skills rs JOIN skills s ON s.id = rs.skill_id
                     WHERE rs.visit_request_id = r.id), '{}') AS skills,
           COALESCE((SELECT array_agg(sg.volunteer_id::int)
                     FROM visit_suggestions sg
                     WHERE sg.visit_request_id = r.id AND r.status IN ('open', 'rescheduled')
                       AND NOT EXISTS (SELECT 1 FROM visit_declines d
                                       WHERE d.visit_request_id = r.id
                                         AND d.volunteer_id = sg.volunteer_id
                                         AND d.declined_at >= sg.created_at)), '{}') AS offers,
           rep.impression, rep.duration_result, rep.notes AS report_notes, rep.created_at AS report_at
    FROM visit_requests r
    JOIN care_recipients cr ON cr.id = r.care_recipient_id
    JOIN cities c ON c.id = cr.city_id
    LEFT JOIN visit_reports rep ON rep.visit_request_id = r.id
    WHERE cr.city_id IN ${sql(cityIds)}
    ORDER BY r.starts_at`;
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
    offers: r.offers.map(memberId),
    previous: r.previous_volunteer_id ? [memberId(r.previous_volunteer_id)] : [],
    reason: r.status === "declined" ? (r.decline_reason ?? "") : "",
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

  // Volunteers in their cities (any status, for "Accounts to review" and names), plus the
  // volunteers of the visits above.
  const visitVolunteers = rows.flatMap((r) =>
    [r.volunteer_id, r.previous_volunteer_id].filter((x): x is number => !!x),
  );
  const volunteers = await sql<VolunteerRow[]>`
    SELECT u.id::int AS id, u.full_name, u.email, u.phone, u.account_status AS status, u.created_at,
           c.name AS city, v.gender, v.birth_year, v.interests, v.motivation,
           COALESCE((SELECT array_agg(s.name ORDER BY s.name)
                     FROM volunteer_skills vs JOIN skills s ON s.id = vs.skill_id
                     WHERE vs.volunteer_id = u.id), '{}') AS skills,
           COALESCE(st.completed_visits, 0)::int AS completed
    FROM users u JOIN volunteers v ON v.user_id = u.id JOIN cities c ON c.id = v.city_id
    LEFT JOIN volunteer_stats st ON st.volunteer_id = u.id
    WHERE v.city_id IN ${sql(cityIds)} OR u.id IN ${sql(visitVolunteers.length ? visitVolunteers : [0])}
    ORDER BY u.full_name`;
  const members: Member[] = volunteers.map((v) => {
    const [vFirst, vLast] = splitName(v.full_name);
    return {
      id: memberId(v.id),
      role: "volunteer",
      joined: v.created_at.getTime(),
      status: v.status,
      email: v.email,
      phone: v.phone,
      area: v.city,
      skills: v.skills.join(", "),
      first: vFirst,
      last: vLast,
      city: v.city,
      gender: v.gender,
      birthYear: v.birth_year,
      skillList: v.skills,
      interests: v.interests ?? "",
      motivation: v.motivation ?? "",
      completedVisits: v.completed, // volunteer_stats.completed_visits
    };
  });

  // Pending managers: only for managers who may approve them
  if (me.can_approve) {
    const pending = await sql<{ id: number; full_name: string; email: string; phone: string; created_at: Date }[]>`
      SELECT u.id::int AS id, u.full_name, u.email, u.phone, u.created_at
      FROM users u JOIN managers m ON m.user_id = u.id
      WHERE u.role = 'manager' AND u.account_status = 'pending'
      ORDER BY u.created_at`;
    for (const m of pending) {
      const [mFirst, mLast] = splitName(m.full_name);
      members.push({
        id: memberId(m.id),
        role: "manager",
        joined: m.created_at.getTime(),
        status: "pending",
        email: m.email,
        phone: m.phone,
        area: "",
        skills: "",
        first: mFirst,
        last: mLast,
      });
    }
  }

  return { me: member, people, visits, members, office: base.office, ...common };
}

// ---------- the recommender (outside a transaction: it may take a few seconds) ----------

/** Recommendations for a request in this manager's cities. */
export async function managerRecommendations(
  sql: Sql,
  userId: number,
  id: unknown,
  baseUrl?: string,
): Promise<Recommendations> {
  const me = await approvedMe(sql, userId);
  const requestId = visitId.parse(id);
  await ownRequest(sql, me, requestId);
  const result = await fetchRecommendations(requestId, baseUrl);
  if (result.status !== "unavailable") return result;
  // Not running, 503 or another error (409 and 404 come back as "message"): the same filters
  // as backend/recommender/recommend.py, without the ranking.
  return { status: "fallback", items: await availableVolunteers(sql, requestId) };
}

/**
 * Volunteers who could take this request, sorted by name. The filters of recommend.py:
 * approved, in the person's city, the person's gender and age preference (age in the visit's
 * year: under 30 / 30 to 60 / over 60), no other confirmed visit that day (Vienna time),
 * and did not decline this request.
 */
export async function availableVolunteers(sql: Sql, requestId: number) {
  const rows = await sql<{ id: number; full_name: string }[]>`
    WITH r AS (
      SELECT vr.id, cr.city_id, cr.preferred_volunteer_gender AS gender,
             cr.preferred_volunteer_age AS age,
             extract(year FROM vr.starts_at AT TIME ZONE 'Europe/Vienna')::int AS visit_year,
             (vr.starts_at AT TIME ZONE 'Europe/Vienna')::date AS visit_date
      FROM visit_requests vr JOIN care_recipients cr ON cr.id = vr.care_recipient_id
      WHERE vr.id = ${requestId})
    SELECT u.id::int AS id, u.full_name
    FROM r
    JOIN volunteers v ON v.city_id = r.city_id
    JOIN users u ON u.id = v.user_id
    WHERE u.role = 'volunteer'
      AND u.account_status = 'approved'
      AND (r.gender = 'any' OR r.gender = v.gender)
      AND (r.age = 'any' OR r.age =
             CASE WHEN r.visit_year - v.birth_year < 30 THEN 'under_30'
                  WHEN r.visit_year - v.birth_year <= 60 THEN '30_to_60'
                  ELSE 'over_60' END)
      AND NOT EXISTS (SELECT 1 FROM visit_requests other
                      WHERE other.volunteer_id = v.user_id AND other.id <> r.id
                        AND other.status = 'confirmed'
                        AND (other.starts_at AT TIME ZONE 'Europe/Vienna')::date = r.visit_date)
      AND NOT EXISTS (SELECT 1 FROM visit_declines d
                      WHERE d.visit_request_id = r.id AND d.volunteer_id = v.user_id)
    ORDER BY u.full_name`;
  return rows.map((v) => ({ volunteer: memberId(v.id), name: v.full_name }));
}

// ---------- writing: the manager's actions ----------

export async function managerAction(
  sql: Sql,
  userId: number,
  action: string,
  b: Record<string, unknown>,
): Promise<ActionResult | void> {
  const me = await readMe(sql, userId);
  if (!me) throw new Validation("Sign in to continue.");

  // Own account: also for a manager who is still waiting for approval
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
    case "delete":
      return deleteAccount(sql, userId, b);
  }

  if (me.status !== "approved") throw new Validation("Your account is waiting for approval.");
  switch (action) {
    case "approve":
      return reviewAccount(sql, me, b);
    case "review":
      return reviewRequest(sql, me, b);
    case "suggest":
      return suggest(sql, me, b);
    case "guide":
      return saveGuide(sql, b);
    case "deleteGuide": {
      const id = z.coerce.number().int().positive().parse(b.id);
      await sql`DELETE FROM guidelines WHERE id = ${id}`;
      return;
    }
    default:
      throw new Validation("You don’t have access to this action.");
  }
}

async function approvedMe(sql: Sql, userId: number) {
  const me = await readMe(sql, userId);
  if (!me || me.status !== "approved") throw new Validation("You don’t have access to this action.");
  return me;
}

/** A request in one of the manager's cities, or an error. */
async function ownRequest(sql: Sql, me: Me, id: number) {
  const [r] = await sql<{ status: string; future: boolean; city_id: number }[]>`
    SELECT r.status, r.starts_at > now() AS future, cr.city_id
    FROM visit_requests r JOIN care_recipients cr ON cr.id = r.care_recipient_id
    WHERE r.id = ${id}`;
  if (!r || !me.city_ids.includes(r.city_id))
    throw new Validation("You don’t have access to this action.");
  return r;
}

/**
 * Approve or decline an account.
 * - Volunteer: must live in one of the manager's cities. On approval this manager becomes their
 *   group leader (volunteers.manager_id) if they have none yet.
 * - Manager: only with can_approve_managers; approving needs at least one city (manager_cities).
 */
async function reviewAccount(sql: Sql, me: Me, b: Record<string, unknown>) {
  const status = z.enum(["approved", "declined"]).parse(b.status);
  const target = userIdOf(String(b.id ?? ""));
  const [user] = target
    ? await sql<{ role: string; city_id: number | null }[]>`
        SELECT u.role, v.city_id FROM users u LEFT JOIN volunteers v ON v.user_id = u.id
        WHERE u.id = ${target}`
    : [];
  if (!target || !user || target === me.id) throw new Validation("You don’t have access to this action.");

  if (user.role === "volunteer") {
    if (!user.city_id || !me.city_ids.includes(user.city_id))
      throw new Validation("You don’t have access to this action.");
    await sql`UPDATE users SET account_status = ${status} WHERE id = ${target}`;
    if (status === "approved")
      await sql`UPDATE volunteers SET manager_id = COALESCE(manager_id, ${me.id}) WHERE user_id = ${target}`;
    return;
  }
  if (user.role === "manager") {
    if (!me.can_approve) throw new Validation("Only some managers may approve new managers.");
    if (status === "approved") {
      const names = z
        .array(z.string())
        .min(1, "Choose at least one city for the new manager.")
        .parse(b.cities ?? []);
      const cities = await sql<{ id: number }[]>`SELECT id FROM cities WHERE name IN ${sql(names)}`;
      if (cities.length !== new Set(names).size) throw new Validation("Choose cities from the list.");
      await sql`DELETE FROM manager_cities WHERE manager_id = ${target}`;
      await sql`
        INSERT INTO manager_cities (manager_id, city_id)
        SELECT ${target}, id FROM cities WHERE name IN ${sql(names)}`;
    }
    await sql`UPDATE users SET account_status = ${status} WHERE id = ${target}`;
    return;
  }
  throw new Validation("Family accounts do not need approval.");
}

/** Approve: pending_approval -> open (future only). Decline: a reason for the family is required. */
async function reviewRequest(sql: Sql, me: Me, b: Record<string, unknown>) {
  const id = visitId.parse(b.id);
  const status = z.enum(["approved", "declined"]).parse(b.status);
  const r = await ownRequest(sql, me, id);
  if (r.status !== "pending_approval") throw new Validation("This request was already reviewed.");
  if (status === "approved") {
    if (!r.future) throw new Validation("This request is in the past and cannot be approved.");
    await sql`UPDATE visit_requests SET status = 'open' WHERE id = ${id}`;
    return;
  }
  const why = reason("Write a reason for the family.").parse(b.reason);
  await sql`UPDATE visit_requests SET status = 'declined', decline_reason = ${why} WHERE id = ${id}`;
}

/** Suggest a request to volunteers (visit_suggestions), with an optional note from the manager. */
async function suggest(sql: Sql, me: Me, b: Record<string, unknown>) {
  const id = visitId.parse(b.id);
  const r = await ownRequest(sql, me, id);
  if (!["open", "rescheduled"].includes(r.status) || !r.future)
    throw new Validation("Only open or rescheduled future requests can be suggested.");
  const volunteers = z
    .array(z.string())
    .min(1, "Choose at least one volunteer.")
    .max(50)
    .parse(b.offers)
    .map((key) => userIdOf(key));
  if (volunteers.some((v) => v === null)) throw new Validation("Choose volunteers from the list.");
  const ids = volunteers as number[];
  const ok = await sql<{ id: number }[]>`
    SELECT u.id::int AS id FROM users u JOIN volunteers v ON v.user_id = u.id
    WHERE u.id IN ${sql(ids)} AND u.role = 'volunteer' AND u.account_status = 'approved'
      AND v.city_id = ${r.city_id}`;
  if (ok.length !== new Set(ids).size)
    throw new Validation("Only approved volunteers from the person’s city can be suggested.");
  const text = note.parse(b.note ?? "");
  // The same request is suggested to a volunteer only once (UNIQUE): a second time is ignored.
  await sql`
    INSERT INTO visit_suggestions (manager_id, volunteer_id, visit_request_id, note)
    SELECT ${me.id}, v, ${id}, ${text || null} FROM unnest(${ids}::bigint[]) AS v
    ON CONFLICT (volunteer_id, visit_request_id) DO NOTHING`;
}

/** Add (sort_order = last + 1) or edit a guideline. */
async function saveGuide(sql: Sql, b: Record<string, unknown>) {
  const input = z
    .object({ title: short, body: z.string().trim().min(1, "Write the text.").max(5000) })
    .parse(b);
  if (b.id) {
    const id = z.coerce.number().int().positive().parse(b.id);
    const done = await sql`
      UPDATE guidelines SET title = ${input.title}, body = ${input.body}, updated_at = now()
      WHERE id = ${id} RETURNING id`;
    if (!done.length) throw new Validation("This guideline no longer exists.");
    return;
  }
  await sql`
    INSERT INTO guidelines (title, body, sort_order)
    SELECT ${input.title}, ${input.body}, COALESCE(MAX(sort_order), 0) + 1 FROM guidelines`;
}

