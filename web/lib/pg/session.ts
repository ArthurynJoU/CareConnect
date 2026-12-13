// Login sessions in the sessions table (backend/careconnect_schema.sql, section 18).
// The browser keeps a random token in the "care_session" cookie; the table keeps only its
// SHA-256 hash, so someone who reads the database cannot log in with it.
import type { Sql } from "./common";
import { digest } from "./password";

export const SESSION_DAYS = 7;

/** The user id of a valid (not expired) session of an approved account, or undefined. */
export async function sessionUser(sql: Sql, token: string): Promise<number | undefined> {
  if (!token) return undefined;
  const [row] = await sql<{ user_id: number }[]>`
    SELECT s.user_id::int AS user_id FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${await digest(token)} AND s.expires_at > now()
      AND u.account_status = 'approved'`; // pending or declined accounts are signed out
  return row?.user_id;
}

/**
 * Starts a session after login or sign-up and returns the token for the cookie.
 * Also removes this user's expired sessions and the browser's previous session.
 */
export async function startSession(sql: Sql, userId: number, oldToken = ""): Promise<string> {
  const token = crypto.randomUUID() + crypto.randomUUID();
  await sql`DELETE FROM sessions WHERE user_id = ${userId} AND expires_at <= now()`;
  if (oldToken) await endSession(sql, oldToken);
  await sql`
    INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES (${await digest(token)}, ${userId}, now() + make_interval(days => ${SESSION_DAYS}))`;
  return token;
}

/** Logout: deletes the session. */
export async function endSession(sql: Sql, token: string) {
  if (token) await sql`DELETE FROM sessions WHERE token_hash = ${await digest(token)}`;
}
