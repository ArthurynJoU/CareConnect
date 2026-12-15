// Keeps the recommender's embeddings up to date (backend/recommender/api.py, POST /embed).
//
// POST /embed takes no input and fills only EMPTY (NULL) embedding columns:
//   volunteers.interests_embedding      <- interests
//   volunteers.help_embedding           <- skill names + motivation
//   care_recipients.interests_embedding <- topics_enjoyed
// It never refreshes a vector whose text changed. So the save code sets a vector to NULL when its
// text really changed (in the same transaction as the save), and the route calls this function
// after the save is committed.
//
// If the recommender is not running, the save has already succeeded: we only log it. The NULL
// stays, so the next successful POST /embed (or `python embed.py`) fills it.

const WAIT_MS = 3000; // the recommender keeps working even if we stop waiting

export async function refreshEmbeddings(baseUrl?: string): Promise<void> {
  if (!baseUrl) return; // no RECOMMENDER_URL: the recommender is switched off (online version)
  try {
    const res = await fetch(new URL("/embed", baseUrl), {
      method: "POST",
      signal: AbortSignal.timeout(WAIT_MS),
    });
    if (!res.ok)
      console.warn(`[embed] recommender answered ${res.status}; embeddings stay empty for now`);
  } catch (e) {
    console.warn(
      "[embed] recommender not reachable or slow; embeddings are filled at the next POST /embed:",
      e instanceof Error ? e.message : e,
    );
  }
}
