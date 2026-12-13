// Deleting an account (every role), after the user confirms with their password.
// Runs inside the route's transaction: if one step fails, nothing is deleted.
//
// What the schema does by itself when the users row is deleted (ON DELETE CASCADE / SET NULL):
//   - the role row (volunteers, relatives, managers), volunteer_skills, care_recipient_relatives,
//     manager_cities, visit_suggestions to this volunteer and the user's sessions are deleted;
//   - visit_requests.volunteer_id / previous_volunteer_id, visit_declines.volunteer_id,
//     visit_requests.created_by, volunteers.manager_id and visit_suggestions.manager_id become NULL,
//     so past visits, reports and decline reasons stay without the name.
import { z } from "zod";
import { Validation, type Sql } from "./common";
import { verifyPassword } from "./password";

export async function deleteAccount(sql: Sql, userId: number, body: Record<string, unknown>) {
  const [me] = await sql<{ role: string; password_hash: string }[]>`
    SELECT role, password_hash FROM users WHERE id = ${userId}`;
  if (!me) throw new Validation("You don’t have access to this action.");
  const ok = await verifyPassword(me.password_hash, z.string().max(128).parse(body.password ?? ""));
  if (!ok) throw new Validation("Your password is incorrect.");

  if (me.role === "volunteer") {
    // Upcoming visits go back to the open list for other volunteers.
    await sql`
      UPDATE visit_requests SET status = 'open', volunteer_id = NULL
      WHERE volunteer_id = ${userId} AND status = 'confirmed' AND starts_at > now()`;
  }

  if (me.role === "relative") {
    // People only this relative looks after are deleted; their visit requests, reports,
    // suggestions and declines go with them (CASCADE). Shared people stay.
    await sql`
      DELETE FROM care_recipients cr
      WHERE cr.id IN (SELECT care_recipient_id FROM care_recipient_relatives WHERE relative_id = ${userId})
        AND NOT EXISTS (SELECT 1 FROM care_recipient_relatives o
                        WHERE o.care_recipient_id = cr.id AND o.relative_id <> ${userId})`;
  }

  if (me.role === "manager") await checkManagerCanLeave(sql, userId);

  await sql`DELETE FROM users WHERE id = ${userId}`;
}

/**
 * A manager may not leave a city without a manager, or the team without someone who can
 * approve new managers. The manager rows are locked first, so two managers who delete their
 * accounts at the same moment cannot both pass these checks.
 */
async function checkManagerCanLeave(sql: Sql, userId: number) {
  // NO KEY UPDATE: two deletions wait for each other, but normal foreign-key checks
  // (e.g. a volunteer getting a manager) are not blocked.
  await sql`SELECT user_id FROM managers FOR NO KEY UPDATE`;

  const [orphan] = await sql<{ name: string }[]>`
    SELECT c.name FROM manager_cities mine JOIN cities c ON c.id = mine.city_id
    WHERE mine.manager_id = ${userId}
      AND NOT EXISTS (
        SELECT 1 FROM manager_cities other JOIN users u ON u.id = other.manager_id
        WHERE other.city_id = mine.city_id AND other.manager_id <> ${userId}
          AND u.account_status = 'approved')
    ORDER BY c.name LIMIT 1`;
  if (orphan)
    throw new Validation(
      `You are the last manager for ${orphan.name}. Another manager must take over ${orphan.name} before you can delete your account.`,
    );

  const [last] = await sql`
    SELECT 1 FROM managers m
    WHERE m.user_id = ${userId} AND m.can_approve_managers
      AND NOT EXISTS (
        SELECT 1 FROM managers o JOIN users u ON u.id = o.user_id
        WHERE o.user_id <> ${userId} AND o.can_approve_managers AND u.account_status = 'approved')`;
  if (last)
    throw new Validation(
      "You are the last manager who can approve new managers. Another manager must get this right before you can delete your account.",
    );
}
