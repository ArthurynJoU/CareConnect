import { eq, and } from "drizzle-orm";
import { getDb } from "@/db";
import { workspaces } from "@/db/schema";
import {
  act,
  initial,
  identify,
  visible,
  digest,
  Validation,
  type Records,
} from "@/lib/service";
import type { View } from "@/lib/model";
import { z } from "zod";
import { getChatGPTUser } from "../../chatgpt-auth";
import { env } from "cloudflare:workers";
import { hasDatabase, withSql } from "@/lib/pg/client";
import { sessionUser, startSession } from "@/lib/pg/session";
import {
  loginPostgres,
  memberId,
  readGuides,
  readOptions,
  roleOf,
  userIdOf,
  type ActionResult,
  type Sql,
} from "@/lib/pg/common";
import { registerVolunteer, volunteerAction, volunteerView } from "@/lib/pg/volunteer";
import { registerRelative, relativeAction, relativeView } from "@/lib/pg/relative";
import { refreshEmbeddings } from "@/lib/pg/embed";

export const dynamic = "force-dynamic";
const response = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store, private", Vary: "Cookie" },
  });

/** Clear messages for the "one visit per day" indexes (if two saves happen at the same moment). */
const uniqueMessages: Record<string, string> = {
  one_visit_per_day_per_recipient:
    "This person already has a visit on this day. Only one visit per day is possible, please choose another date.",
  one_visit_per_day_per_volunteer: "You can accept one visit per day.",
};

/** The view of a signed-in PostgreSQL volunteer or relative. */
async function postgresView(sql: Sql, userId: number, base: Pick<View, "office">) {
  const role = await roleOf(sql, userId);
  if (role === "volunteer") return volunteerView(sql, userId, base);
  if (role === "relative") return relativeView(sql, userId, base);
  return undefined;
}
/** One action of a signed-in PostgreSQL volunteer or relative (inside a transaction). */
async function postgresAction(
  sql: Sql,
  userId: number,
  action: string,
  body: Record<string, unknown>,
): Promise<ActionResult | void> {
  const role = await roleOf(sql, userId);
  if (role === "volunteer") return volunteerAction(sql, userId, action, body);
  if (role === "relative") return relativeAction(sql, userId, action, body);
  throw new Validation("Sign in to continue.");
}
/** POST /embed on the recommender after a save; never fails the save (see lib/pg/embed.ts). */
const embed = () => refreshEmbeddings(env.RECOMMENDER_URL || undefined);

/**
 * Volunteers and relatives live in PostgreSQL; manager accounts still live in D1.
 * For D1 users and signed-out visitors, the view still gets the PostgreSQL guidelines and the
 * city/skill lists (the sign-up form needs them). If PostgreSQL cannot be reached, the D1 view
 * is shown as before.
 */
async function d1View(records: Records, view: View): Promise<View> {
  if (!hasDatabase()) return view;
  try {
    return await withSql(async (sql) => ({
      ...view,
      guides: await readGuides(sql),
      options: await readOptions(sql),
    }));
  } catch (e) {
    console.error("[postgres] could not read guidelines and lists:", e);
    return view;
  }
}

async function handle(req: Request) {
  try {
    const owner =
      (await getChatGPTUser())?.userId ||
      (process.env.NODE_ENV === "development" ? "local-development" : null);
    if (!owner)
      return response({ error: "Sign in to the private site first." }, 401);
    const token =
      req.headers.get("cookie")?.match(/(?:^|;\s*)care_session=([^;]+)/)?.[1] ||
      "";
    const hash = await digest(token);
    const db = getDb();
    const row = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.owner, owner))
      .get();
    const records: Records = row ? JSON.parse(row.records) : initial();
    const pgUser = userIdOf(sessionUser(records, hash) ?? "");

    /** The view for a PostgreSQL user; if the user row is gone, the signed-out view. */
    const pgView = async (userId: number) =>
      (await withSql((sql) => postgresView(sql, userId, records))) ??
      d1View(records, visible(records));

    if (req.method === "GET") {
      if (pgUser) return response({ view: await pgView(pgUser) });
      return response({
        view: await d1View(records, visible(records, identify(records, hash))),
      });
    }
    if (
      !req.headers.get("content-type")?.startsWith("application/json") ||
      req.headers.get("sec-fetch-site") === "cross-site"
    )
      return response({ error: "Request rejected." }, 403);
    const data = await req.text();
    if (data.length > 40000)
      return response({ error: "This entry is too long." }, 413);
    const { action, body } = z
      .object({ action: z.string(), body: z.record(z.unknown()) })
      .parse(JSON.parse(data));

    /** Saves the D1 document (sessions, D1 accounts...). False if someone changed it meanwhile. */
    async function save() {
      const payload = JSON.stringify(records);
      const changed = row
        ? await db
            .update(workspaces)
            .set({ records: payload, revision: row.revision + 1 })
            .where(
              and(
                eq(workspaces.owner, owner!),
                eq(workspaces.revision, row.revision),
              ),
            )
            .returning({ revision: workspaces.revision })
        : await db
            .insert(workspaces)
            .values({ owner: owner!, records: payload })
            .onConflictDoNothing()
            .returning({ revision: workspaces.revision });
      return changed.length > 0;
    }
    const conflict = () =>
      response({ error: "This record changed. Refresh and try again." }, 409);
    function withCookie(res: Response, session: string | undefined) {
      const secure = process.env.NODE_ENV === "development" ? "" : "; Secure";
      res.headers.set(
        "Set-Cookie",
        "care_session=" +
          (session || "") +
          "; HttpOnly; SameSite=Lax; Path=/; Max-Age=" +
          (session ? 604800 : 0) +
          secure,
      );
      return res;
    }

    // --- PostgreSQL volunteers and relatives ---
    // Sign in: their emails are checked against users.password_hash; other emails go on to D1.
    // Sign up as a volunteer or family member: the account is created in PostgreSQL.
    let newUser: number | undefined,
      runEmbed = false;
    if (action === "login" && hasDatabase())
      newUser = (
        await withSql((sql) => loginPostgres(sql, body.email, body.password))
      )?.id;
    if (action === "register" && body.role === "volunteer") {
      newUser = await withSql((sql) =>
        sql.begin((tx) => registerVolunteer(tx, body)),
      );
      runEmbed = true; // a new volunteer has empty embeddings
    }
    if (action === "register" && body.role === "family") {
      const created = await withSql((sql) =>
        sql.begin((tx) => registerRelative(tx, body)),
      );
      newUser = created.userId;
      runEmbed = created.embed;
    }
    if (newUser) {
      if (runEmbed) await embed();
      const session = await startSession(records, memberId(newUser), hash);
      if (!(await save())) return conflict();
      return withCookie(response({ view: await pgView(newUser) }), session);
    }
    // A signed-in PostgreSQL user: everything except signing out and the contact form goes there.
    if (pgUser && action !== "logout" && action !== "contact") {
      const result = await withSql((sql) =>
        sql.begin((tx) => postgresAction(tx, pgUser, action, body)),
      );
      if (result?.embed) await embed(); // after the commit
      return response({ view: await pgView(pgUser), target: result?.target });
    }

    // --- everyone else: his D1 code, unchanged ---
    const result = await act(records, hash, action, body);
    if (!(await save())) return conflict();
    // The contact form is kept in D1; a volunteer stays signed in afterwards.
    if (pgUser && action === "contact")
      return response({ view: await pgView(pgUser) });
    const res = response({
      view: await d1View(records, visible(records, result.account)),
      code: result.code,
      target: result.target,
    });
    if (result.session || result.clear) withCookie(res, result.session);
    return res;
  } catch (e) {
    if (e instanceof Validation) return response({ error: e.message }, 400);
    const constraint = (e as { constraint_name?: string })?.constraint_name;
    if (constraint && uniqueMessages[constraint])
      return response({ error: uniqueMessages[constraint] }, 400);
    if (e instanceof z.ZodError)
      return response(
        { error: e.issues[0]?.message || "Check the form." },
        400,
      );
    console.error("[care api]", e);
    return response(
      { error: "Couldn’t load your data. Please try again." },
      500,
    );
  }
}
export const GET = handle;
export const POST = handle;
