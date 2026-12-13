// Parts shared by the volunteer and the relative code: ids, form rules, login and small helpers.
//
// Every function takes `sql` as its first input: the route passes a transaction on a real
// connection, the tests pass a transaction that is rolled back at the end.
import type postgres from "postgres";
import { z } from "zod";
import type { Recipient, View, Visit } from "../model";
import { verifyPassword } from "./password";

export type Sql = postgres.ISql;

/** An error whose message is shown to the user (answered with status 400). */
export class Validation extends Error {}

/** What an action tells the route: run POST /embed afterwards, and which page to open. */
/** What an action asks the route to do after the commit. sms: text for SMS_TO (lib/pg/sms.ts). */
export type ActionResult = { embed?: boolean; target?: string; sms?: string };

export type PgRole = "volunteer" | "relative" | "manager";

// ---------- ids ----------
// users.id 4 <-> "pg:4"; care_recipients.id 2 <-> "pg-r:2"
export const memberId = (userId: number) => "pg:" + userId;
export function userIdOf(member: string): number | null {
  const match = /^pg:(\d+)$/.exec(member);
  return match ? Number(match[1]) : null;
}
export const recipientKey = (id: number) => "pg-r:" + id;
export function recipientIdOf(key: unknown): number | null {
  const match = /^pg-r:(\d+)$/.exec(String(key ?? ""));
  return match ? Number(match[1]) : null;
}

// ---------- form rules ----------
export const short = z.string().trim().min(1, "Fill in all required fields.").max(160);
export const note = z.string().trim().max(2500).default("");
export const email = z
  .string()
  .trim()
  .email("Enter a valid email address.")
  .max(254)
  .toLowerCase();
export const tel = z
  .string()
  .trim()
  .max(30)
  .regex(/^\+?[0-9 ()-]{5,30}$/, "Enter a valid phone number.")
  .refine((v) => v.replace(/\D/g, "").length >= 5, "Enter a valid phone number.");
export const password = z.string().min(8, "Use at least 8 characters.").max(128);
export const visitId = z.coerce.number().int().positive();
export const birthYear = (message: string) =>
  z.coerce
    .number({ invalid_type_error: message })
    .int(message)
    .min(1900, message)
    .max(new Date().getFullYear(), message);
/** Values of a { key: label } map as a zod enum, with one clear message. */
export const oneOf = <T extends Record<string, string>>(map: T, message: string) =>
  z.enum(Object.keys(map) as [keyof T & string, ...(keyof T & string)[]], {
    errorMap: () => ({ message }),
  });
export const skillList = z.array(z.string().max(160)).max(50).default([]);

/** Sign-up and Account fields of a relative or manager (users has no city column). */
export const accountDetails = z.object({
  first: short,
  last: short,
  email,
  phone: tel, // users.phone is NOT NULL
});

// ---------- login ----------

/**
 * Checks email and password against users.password_hash, for every role.
 * Returns `undefined` when no user has this email. A wrong password is an error.
 */
export async function loginPostgres(
  sql: Sql,
  emailInput: unknown,
  passwordInput: unknown,
): Promise<{ id: number; role: PgRole } | undefined> {
  const address = email.safeParse(emailInput);
  if (!address.success) return undefined;
  const [user] = await sql<
    { id: number; role: PgRole; password_hash: string; account_status: string }[]
  >`
    SELECT u.id::int AS id, u.role, u.password_hash, u.account_status
    FROM users u
    LEFT JOIN volunteers v ON v.user_id = u.id
    LEFT JOIN relatives r ON r.user_id = u.id
    LEFT JOIN managers m ON m.user_id = u.id
    WHERE lower(u.email) = ${address.data}
      AND ((u.role = 'volunteer' AND v.user_id IS NOT NULL)
        OR (u.role = 'relative' AND r.user_id IS NOT NULL)
        OR (u.role = 'manager' AND m.user_id IS NOT NULL))`;
  if (!user) return undefined;
  const ok = await verifyPassword(user.password_hash, z.string().max(128).parse(passwordInput));
  if (!ok) throw new Validation("Email or password is incorrect.");
  // Volunteers and managers can only sign in after a manager approved them (relatives are
  // approved automatically). The message comes after the password check, so it does not tell
  // strangers which emails have an account.
  if (user.account_status === "pending") throw new Validation(PENDING_MESSAGE);
  if (user.account_status !== "approved")
    throw new Validation(
      "Your account was not approved. If you think this is a mistake, please contact us.",
    );
  return { id: user.id, role: user.role };
}

export const PENDING_MESSAGE =
  "Your account is waiting for a manager’s approval. You can sign in once it is approved.";

/** The role of a signed-in PostgreSQL user, or undefined if the row is gone. */
/**
 * The relative an SMS about a visit is for: the one who created the request ("Your contact"),
 * or, if that account is gone, the first linked relative by name.
 */
export async function familyContact(sql: Sql, requestId: number): Promise<string | undefined> {
  const [row] = await sql<{ full_name: string }[]>`
    SELECT u.full_name
    FROM visit_requests r
    JOIN care_recipient_relatives crr ON crr.care_recipient_id = r.care_recipient_id
    JOIN users u ON u.id = crr.relative_id
    WHERE r.id = ${requestId}
    ORDER BY (u.id = r.created_by) DESC, u.full_name
    LIMIT 1`;
  return row?.full_name;
}

export async function roleOf(sql: Sql, userId: number) {
  const [user] = await sql<{ role: string }[]>`SELECT role FROM users WHERE id = ${userId}`;
  return user?.role;
}

// ---------- shared reads ----------

export async function readGuides(sql: Sql) {
  const rows = await sql<{ id: number; title: string; body: string }[]>`
    SELECT id::int AS id, title, body FROM guidelines ORDER BY sort_order`;
  return rows.map((g) => ({ id: String(g.id), title: g.title, body: g.body }));
}

/** Choices for the City, Skills and Activity fields and the feed filters. */
export async function readOptions(sql: Sql): Promise<View["options"]> {
  const cities = await sql<{ name: string }[]>`SELECT name FROM cities ORDER BY name`;
  const skills = await sql<{ name: string }[]>`SELECT name FROM skills ORDER BY name`;
  const activities = await sql<View["options"]["activities"]>`
    SELECT name, for_whom AS "forWhom" FROM activities ORDER BY for_whom NULLS LAST, id`;
  return {
    cities: cities.map((c) => c.name),
    skills: skills.map((s) => s.name),
    activities: [...activities],
  };
}

/**
 * Care recipients as his `Recipient` objects (profile, emergency contact, preferences).
 * `owner` and `relationship` are filled in by the relative view.
 */
export async function readRecipients(sql: Sql, ids: number[]): Promise<Recipient[]> {
  if (!ids.length) return [];
  const rows = await sql<
    {
      id: number;
      full_name: string;
      birth_year: number;
      city: string;
      about: string | null;
      daily_routine: string | null;
      what_helps: string | null;
      triggers: string | null;
      topics_enjoyed: string | null;
      must_know: string | null;
      preferred_volunteer_gender: Recipient["preferredGender"];
      preferred_volunteer_age: Recipient["preferredAge"];
      emergency_name: string;
      emergency_phone: string;
    }[]
  >`
    SELECT cr.id::int AS id, cr.full_name, cr.birth_year, c.name AS city, cr.about,
           cr.daily_routine, cr.what_helps, cr.triggers, cr.topics_enjoyed, cr.must_know,
           cr.preferred_volunteer_gender, cr.preferred_volunteer_age,
           cr.emergency_name, cr.emergency_phone
    FROM care_recipients cr JOIN cities c ON c.id = cr.city_id
    WHERE cr.id IN ${sql(ids)}
    ORDER BY cr.full_name`;
  return rows.map((p) => {
    const [first, last] = splitName(p.full_name);
    return {
      id: recipientKey(p.id),
      owner: "",
      first,
      last,
      area: p.city,
      city: p.city,
      birthYear: p.birth_year,
      contact: p.emergency_name,
      phone: p.emergency_phone,
      about: p.about ?? "",
      routine: p.daily_routine ?? "",
      help: p.what_helps ?? "",
      avoid: p.triggers ?? "",
      interests: p.topics_enjoyed ?? "",
      mustKnow: p.must_know ?? "",
      preferredGender: p.preferred_volunteer_gender,
      preferredAge: p.preferred_volunteer_age,
    };
  });
}

// ---------- small helpers ----------

export async function findCity(sql: Sql, name: string): Promise<number> {
  const [city] = await sql<{ id: number }[]>`SELECT id FROM cities WHERE name = ${name}`;
  if (!city) throw new Validation("Choose a city from the list.");
  return city.id;
}

export async function checkEmailFree(sql: Sql, address: string, except = 0) {
  const [used] = await sql`SELECT 1 FROM users WHERE lower(email) = ${address} AND id <> ${except}`;
  if (used)
    throw new Validation(
      except
        ? "This email is already in use."
        : "This email is already registered. Sign in or use a different email.",
    );
}

export const fullNameOf = (f: { first: string; last: string }) => `${f.first} ${f.last}`;
export function splitName(full: string): [string, string] {
  const space = full.indexOf(" ");
  return space < 0 ? [full, ""] : [full.slice(0, space), full.slice(space + 1)];
}
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Our statuses -> his. 'rescheduled' keeps its name and shows as "Rescheduled". */
export function toVisitStatus(status: string): Visit["status"] {
  switch (status) {
    case "pending_approval":
      return "pending";
    case "open":
    case "rescheduled":
    case "confirmed":
    case "cancelled":
    case "completed":
    case "declined":
      return status;
    default:
      return "pending";
  }
}
