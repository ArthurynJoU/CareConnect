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
import { z } from "zod";
import { getChatGPTUser } from "../../chatgpt-auth";

export const dynamic = "force-dynamic";
const response = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store, private", Vary: "Cookie" },
  });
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
    if (req.method === "GET")
      return response({ view: visible(records, identify(records, hash)) });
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
    const result = await act(records, hash, action, body);
    const payload = JSON.stringify(records);
    const changed = row
      ? await db
          .update(workspaces)
          .set({ records: payload, revision: row.revision + 1 })
          .where(
            and(
              eq(workspaces.owner, owner),
              eq(workspaces.revision, row.revision),
            ),
          )
          .returning({ revision: workspaces.revision })
      : await db
          .insert(workspaces)
          .values({ owner, records: payload })
          .onConflictDoNothing()
          .returning({ revision: workspaces.revision });
    if (!changed.length)
      return response(
        { error: "This record changed. Refresh and try again." },
        409,
      );
    const res = response({
      view: visible(records, result.account),
      code: result.code,
      target: result.target,
    });
    if (result.session || result.clear) {
      const secure = process.env.NODE_ENV === "development" ? "" : "; Secure";
      res.headers.set(
        "Set-Cookie",
        "care_session=" +
          (result.session || "") +
          "; HttpOnly; SameSite=Lax; Path=/; Max-Age=" +
          (result.session ? 604800 : 0) +
          secure,
      );
    }
    return res;
  } catch (e) {
    if (e instanceof Validation) return response({ error: e.message }, 400);
    if (e instanceof z.ZodError)
      return response(
        { error: e.issues[0]?.message || "Check the form." },
        400,
      );
    return response(
      { error: "Couldn’t load your data. Please try again." },
      500,
    );
  }
}
export const GET = handle;
export const POST = handle;
