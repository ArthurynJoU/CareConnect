"""Rank volunteers for one visit request.

Usage:
    python recommend.py <visit_request_id>

Only READS the database (the connection is read-only). Run embed.py first,
otherwise all similarity factors are 0.

API use:
    from recommend import recommend
    rows = recommend(conn, model, visit_request_id)
recommend() raises ValueError if the request does not exist and
RequestNotFreeError if its status is not in FREE_STATUSES.
"""

import sys

from embed import build_text, connect, load_model

# --- Score weights (sum = 1) ---
W_FAMILIARITY = 0.2
W_SHARED_INTERESTS = 0.3
W_FIT_FOR_TASK = 0.3
W_SKILL_MATCH = 0.2

# --- Cosine similarity -> 0..1: at or below LOW = 0, at or above HIGH = 1 ---
# shared_interests (short interest texts on both sides)
COS_LOW = 0.1
COS_HIGH = 0.6
# fit_for_task (help text vs. long care-recipient/request text): p10 and p90 of all
# approved-volunteer x visit-request pairs (-0.005 / 0.300, December 2026 test data)
COS_HELP_LOW = 0.0
COS_HELP_HIGH = 0.30

# --- Age groups (age = year of the visit - birth_year) ---
AGE_UNDER_30 = 30  # age < 30          -> 'under_30'
AGE_OVER_60 = 60   # age 30..60        -> '30_to_60', age > 60 -> 'over_60'

TIMEZONE = "Europe/Vienna"

# --- Only requests that still need a volunteer get recommendations ---
FREE_STATUSES = ("open", "rescheduled")


class RequestNotFreeError(Exception):
    """The request exists, but its status does not allow recommendations.

    Not a ValueError on purpose: an API can tell "not found" and "not free" apart.
    """

    def __init__(self, request_id, status):
        self.request_id = request_id
        self.status = status
        super().__init__(f"Request {request_id} is {status}. Recommendations are only "
                         f"made for {' or '.join(FREE_STATUSES)} requests.")

# The request and its care recipient. triggers is never selected.
REQUEST_SQL = """
SELECT r.id, r.title, r.description, r.status, r.care_recipient_id,
       (r.starts_at AT TIME ZONE %(tz)s)::date                    AS visit_date,
       extract(year FROM r.starts_at AT TIME ZONE %(tz)s)::int    AS visit_year,
       cr.full_name, cr.city_id, cr.about, cr.what_helps, cr.must_know,
       cr.preferred_volunteer_gender, cr.preferred_volunteer_age,
       (SELECT count(*) FROM visit_request_skills WHERE visit_request_id = r.id) AS required_skills
FROM visit_requests r
JOIN care_recipients cr ON cr.id = r.care_recipient_id
WHERE r.id = %(request_id)s
"""

# All filters are applied here; the raw factor inputs are returned for Python.
CANDIDATES_SQL = """
SELECT v.user_id, u.full_name,
       EXISTS (SELECT 1 FROM visit_requests past
               WHERE past.volunteer_id = v.user_id
                 AND past.care_recipient_id = %(care_recipient_id)s
                 AND past.status = 'completed')                         AS familiar,
       1 - (v.interests_embedding <=> cr.interests_embedding)           AS cos_interests,
       1 - (v.help_embedding <=> %(fit_vector)s::vector)                AS cos_help,
       (SELECT count(*) FROM visit_request_skills rs
        JOIN volunteer_skills vs ON vs.skill_id = rs.skill_id AND vs.volunteer_id = v.user_id
        WHERE rs.visit_request_id = %(request_id)s)                     AS matched_skills
FROM volunteers v
JOIN users u            ON u.id = v.user_id
JOIN care_recipients cr ON cr.id = %(care_recipient_id)s
WHERE u.role = 'volunteer'
  AND u.account_status = 'approved'
  AND v.city_id = cr.city_id
  AND (cr.preferred_volunteer_gender = 'any' OR cr.preferred_volunteer_gender = v.gender)
  AND (cr.preferred_volunteer_age = 'any' OR cr.preferred_volunteer_age =
         CASE WHEN %(visit_year)s - v.birth_year <  %(age_under_30)s THEN 'under_30'
              WHEN %(visit_year)s - v.birth_year <= %(age_over_60)s  THEN '30_to_60'
              ELSE 'over_60' END)
  AND NOT EXISTS (SELECT 1 FROM visit_requests other            -- one visit per day
                  WHERE other.volunteer_id = v.user_id
                    AND other.id <> %(request_id)s
                    AND other.status = 'confirmed'
                    AND (other.starts_at AT TIME ZONE %(tz)s)::date = %(visit_date)s)
  AND NOT EXISTS (SELECT 1 FROM visit_declines d                 -- declined this request
                  WHERE d.visit_request_id = %(request_id)s
                    AND d.volunteer_id = v.user_id)
"""


def scale_cosine(cosine, low, high):
    """Map a raw cosine to 0..1 between low and high; an empty embedding (None) gives 0."""
    if cosine is None:
        return 0.0
    return min(max((cosine - low) / (high - low), 0.0), 1.0)


def load_request(conn, visit_request_id):
    """Return the request + care recipient as a dict, or raise ValueError."""
    cur = conn.execute(REQUEST_SQL, {"request_id": visit_request_id, "tz": TIMEZONE})
    row = cur.fetchone()
    if row is None:
        raise ValueError(f"visit request {visit_request_id} not found")
    return dict(zip([c.name for c in cur.description], row))


def recommend(conn, model, visit_request_id):
    """Volunteers who pass all filters, sorted by score (highest first)."""
    req = load_request(conn, visit_request_id)
    if req["status"] not in FREE_STATUSES:
        raise RequestNotFreeError(visit_request_id, req["status"])

    fit_text = build_text(req["about"], req["what_helps"], req["must_know"],
                          req["title"], req["description"])
    fit_vector = model.encode(fit_text, normalize_embeddings=True) if fit_text else None

    rows = conn.execute(CANDIDATES_SQL, {
        "request_id": visit_request_id,
        "care_recipient_id": req["care_recipient_id"],
        "fit_vector": fit_vector,
        "visit_year": req["visit_year"],
        "visit_date": req["visit_date"],
        "age_under_30": AGE_UNDER_30,
        "age_over_60": AGE_OVER_60,
        "tz": TIMEZONE,
    }).fetchall()

    required = req["required_skills"]
    results = []
    for user_id, full_name, familiar, cos_interests, cos_help, matched in rows:
        familiarity = 1.0 if familiar else 0.0
        shared_interests = scale_cosine(cos_interests, COS_LOW, COS_HIGH)
        fit_for_task = scale_cosine(cos_help, COS_HELP_LOW, COS_HELP_HIGH)
        skill_match = matched / required if required else 1.0
        score = round(W_FAMILIARITY * familiarity
                      + W_SHARED_INTERESTS * shared_interests
                      + W_FIT_FOR_TASK * fit_for_task
                      + W_SKILL_MATCH * skill_match, 3)
        results.append({
            "user_id": user_id,
            "full_name": full_name,
            "score": score,
            # Rounded for output only; the score above uses the exact values
            "familiarity": round(familiarity, 3),
            "shared_interests": round(shared_interests, 3),
            "fit_for_task": round(fit_for_task, 3),
            "skill_match": round(skill_match, 3),
            "cos_interests": cos_interests,
            "cos_help": cos_help,
        })

    results.sort(key=lambda r: (-r["score"], r["user_id"]))
    for rank, r in enumerate(results, start=1):
        r["rank"] = rank
    return results


def fmt(value):
    return "-" if value is None else f"{value:.3f}"


def main():
    if len(sys.argv) != 2 or not sys.argv[1].isdigit():
        print("Usage: python recommend.py <visit_request_id>", file=sys.stderr)
        sys.exit(1)
    request_id = int(sys.argv[1])

    model = load_model()
    with connect() as conn:
        conn.read_only = True  # PostgreSQL refuses any write from this connection
        try:
            req = load_request(conn, request_id)
            rows = recommend(conn, model, request_id)
        except (ValueError, RequestNotFreeError) as err:
            print(err, file=sys.stderr)
            sys.exit(1)

    print(f"Request {req['id']}: {req['title']} | {req['full_name']} | "
          f"{req['visit_date']} | status {req['status']}")
    if not rows:
        print("No matching volunteers")
        return

    print(f"{'rank':>4}  {'id':>3}  {'name':<18} {'score':>6}  {'famil':>5}  {'inter':>5}  "
          f"{'fit':>5}  {'skill':>5}  {'cos_int':>7}  {'cos_help':>8}")
    for r in rows:
        print(f"{r['rank']:>4}  {r['user_id']:>3}  {r['full_name']:<18} {r['score']:>6.3f}  "
              f"{fmt(r['familiarity']):>5}  {fmt(r['shared_interests']):>5}  "
              f"{fmt(r['fit_for_task']):>5}  {fmt(r['skill_match']):>5}  "
              f"{fmt(r['cos_interests']):>7}  {fmt(r['cos_help']):>8}")


if __name__ == "__main__":
    main()
