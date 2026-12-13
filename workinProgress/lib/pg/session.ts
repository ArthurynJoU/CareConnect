// Sessions of PostgreSQL volunteers. TEMPORARY: our schema has no sessions table, so they are kept
// in the app's D1 document like his own sessions, with user = "pg:<users.id>".
import { digest, type Records } from "../service";

/** The session's user ("pg:4", or one of his D1 account ids), if the cookie is valid. */
export function sessionUser(records: Records, hash: string): string | undefined {
  return records.sessions.find((s) => s.hash === hash && s.expires > Date.now())?.user;
}

/** Starts a 7-day session (same rules as `login()` in lib/service.ts) and returns the cookie value. */
export async function startSession(records: Records, user: string, oldHash: string) {
  const now = Date.now();
  const token = crypto.randomUUID() + crypto.randomUUID();
  records.sessions = records.sessions
    .filter((s) => s.expires > now && s.hash !== oldHash)
    .slice(-99);
  records.sessions.push({ user, hash: await digest(token), expires: now + 7 * 86400000 });
  return token;
}
