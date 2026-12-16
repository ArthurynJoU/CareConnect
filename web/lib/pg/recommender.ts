// Asks the recommender (backend/recommender/api.py) which volunteers fit a visit request.
// Only the app server calls it, never the browser.
//
// GET /recommendations/{id} answers:
//   200 a list sorted by score: rank, volunteer_id, full_name, score and four factors (0..1):
//       familiarity (20%), shared_interests (30%), fit_for_task (30%), skill_match (20%)
//   409 the request is not open or rescheduled (the text says why)
//   404 the request does not exist
//   503 the recommender cannot reach the database
// Anything else (not running, too slow, unexpected answer) counts as "unavailable".
import type { Recommendations } from "../model";
import { memberId } from "./common";

const WAIT_MS = 5000;

type ApiRow = {
  rank: number;
  volunteer_id: number;
  full_name: string;
  score: number;
  factors: {
    familiarity: number;
    shared_interests: number;
    fit_for_task: number;
    skill_match: number;
  };
};

export async function fetchRecommendations(
  visitRequestId: number,
  baseUrl?: string,
): Promise<Recommendations> {
  // No RECOMMENDER_URL: the recommender is switched off (online version)
  if (!baseUrl) return { status: "unavailable" };
  try {
    const res = await fetch(new URL(`/recommendations/${visitRequestId}`, baseUrl), {
      signal: AbortSignal.timeout(WAIT_MS),
    });
    if (res.status === 409 || res.status === 404) {
      const body = (await res.json().catch(() => ({}))) as { detail?: unknown };
      const message =
        typeof body.detail === "string"
          ? body.detail
          : res.status === 404
            ? "This request was not found."
            : "Recommendations are only made for open or rescheduled requests.";
      return { status: "message", message };
    }
    if (!res.ok) {
      console.warn(`[recommender] answered ${res.status}`);
      return { status: "unavailable" };
    }
    const rows = (await res.json()) as ApiRow[];
    return {
      status: "ok",
      items: [...rows]
        .sort((a, b) => a.rank - b.rank)
        .map((r) => ({
          volunteer: memberId(r.volunteer_id),
          name: r.full_name,
          score: r.score,
          familiarity: r.factors.familiarity,
          sharedInterests: r.factors.shared_interests,
          fitForTask: r.factors.fit_for_task,
          skillMatch: r.factors.skill_match,
        })),
    };
  } catch (e) {
    console.warn("[recommender] not reachable:", e instanceof Error ? e.message : e);
    return { status: "unavailable" };
  }
}
