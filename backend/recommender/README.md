# Recommender

Suggests volunteers for a visit request, best first. Python, runs locally.

| File | What it does |
|---|---|
| `embed.py` | Turns profile texts into vectors (embeddings) and saves them in the database |
| `recommend.py` | Ranks the volunteers for one visit request (only reads the database) |
| `api.py` | HTTP API (FastAPI) for both |
| `test_recommend.py` | Tests (pytest) |
| `try_model.py` | Small demo: how similar a few example texts are; does not use the database |

How the ranking works: see [How the recommender works](#how-the-recommender-works).

The model is [`jinaai/jina-embeddings-v2-base-de`](https://huggingface.co/jinaai/jina-embeddings-v2-base-de)
(German and English, 768 dimensions). It runs on your computer, no API key needed.

The commands below are for Windows (PowerShell), run in `backend/recommender`.
On macOS / Linux use `.venv/bin/python` instead of `.venv\Scripts\python`.

## Setup (once)

You need:

- The database running: see [`backend/README.md`](../README.md)
- Python 3.12 (tested; 3.10 or newer should work)

Create a virtual environment and install the packages:

```
cd backend\recommender
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
```

(macOS / Linux: `python3 -m venv .venv`.) This downloads PyTorch, so it can take a few
minutes. `.venv/` is in `.gitignore`: do not commit it.

## 1. Fill the embeddings (`embed.py`)

```
.venv\Scripts\python embed.py
```

The first run downloads the model (about 0.6 GB) into the Hugging Face cache; later runs use
the copy. Expected output with the test data:

```
volunteers.interests_embedding: 15 updated, 0 skipped (no text)
volunteers.help_embedding: 14 updated, 1 skipped (no text)
care_recipients.interests_embedding: 10 updated, 0 skipped (no text)
```

| Column | Built from |
|---|---|
| `volunteers.interests_embedding` | `interests` |
| `volunteers.help_embedding` | skill names (`volunteer_skills` + `skills`) and `motivation` |
| `care_recipients.interests_embedding` | `topics_enjoyed` (never `triggers`) |

- Only rows where the column is empty (`NULL`) are filled, so running it again is safe
  (`0 updated`). "Skipped" rows have no text to embed and stay empty (in the test data:
  David Horvath has no skills and no motivation).
- Everything is written in one transaction: if the script fails, nothing is saved.
- To use another database, set `DATABASE_URL`, for example
  `postgresql://user:password@host:5432/dbname`. Default: the local Docker database.
- If a profile text changes, set its embedding column back to `NULL` and run the script again;
  it does not update vectors that already exist.
- After the database is recreated, all embeddings are empty: run `embed.py` again.

## 2. Get recommendations (`recommend.py`)

Pass the id of a visit request:

```
.venv\Scripts\python recommend.py 13
```

Example with the test data (request 13 is "Clean the kitchen"):

```
Request 13: Clean the kitchen | Herbert Gruber | 2026-12-19 | status rescheduled
rank   id  name                score  famil  inter    fit  skill  cos_int  cos_help
   1   25  Bernhard Koller     0.800  0.000  1.000  1.000  1.000    0.818     0.558
   2    5  Lukas Steiner       0.244  0.000  0.260  0.552  0.000    0.230     0.166
   3    6  Tomas Kral          0.211  0.000  0.260  0.444  0.000    0.230     0.133
```

- `famil`, `inter`, `fit`, `skill` are the four factors (0 to 1); `cos_int` and `cos_help` are
  the raw cosine similarities, shown to check the calibration.
- The script only reads the database: its connection is read-only.
- A request that does not exist, or that is not `open` or `rescheduled`, prints an error and
  exits with code 1. Find request ids with `SELECT id, title, status FROM visit_requests;`

From Python:

```python
from embed import connect, load_model
from recommend import recommend, RequestNotFreeError

model = load_model()          # slow: load once and reuse
with connect() as conn:
    rows = recommend(conn, model, 13)   # list of dicts, best first
```

`recommend()` raises `ValueError` if the request does not exist and `RequestNotFreeError` if
its status is not `open` or `rescheduled`.

## 3. HTTP API (`api.py`)

```
.venv\Scripts\python -m uvicorn api:app
```

It runs on http://127.0.0.1:8000, with interactive docs at http://127.0.0.1:8000/docs.
The model is loaded once at startup (a few seconds). `--reload` works, but reloads the model
after every code change.

| Endpoint | Answer |
|---|---|
| `GET /recommendations/{visit_request_id}` | **200** list, best first; **404** request does not exist; **409** request is not `open` or `rescheduled`; **422** id is not a number |
| `POST /embed` | **200** fills empty embeddings (like `embed.py`), returns the counts per column |
| both | **503** `Database not reachable` |

Example `GET /recommendations/13` (first item):

```json
{
  "rank": 1,
  "volunteer_id": 25,
  "full_name": "Bernhard Koller",
  "score": 0.8,
  "factors": {"familiarity": 0.0, "shared_interests": 1.0, "fit_for_task": 1.0, "skill_match": 1.0}
}
```

Example `POST /embed`:

```json
{
  "volunteers.interests_embedding": {"updated": 0, "skipped": 0},
  "volunteers.help_embedding": {"updated": 0, "skipped": 1},
  "care_recipients.interests_embedding": {"updated": 0, "skipped": 0}
}
```

- `/recommendations` uses a read-only database connection. `POST /embed` writes in one
  transaction, one call at a time.
- **No login yet.** Anyone who can reach the port can read volunteer names and start
  `POST /embed`. Keep it on `127.0.0.1` (uvicorn's default) or call it only from the web app
  server (`web/`) until there is authentication.

## 4. Tests

The tests use the local database with the test data, so start it and run `embed.py` first:

```
.venv\Scripts\python -m pytest -v
```

Expected: `9 passed`. If the database is not running, every test shows
`Database not reachable at localhost:5432/careconnect`.

What `test_recommend.py` checks (request and volunteer ids are looked up by title and e-mail,
never hard-coded):

| Test | Checks |
|---|---|
| `test_cafe_maria` | Hanna and Petra are in; Jonas (declined) and Sarah (account pending) are not; everyone is from Linz |
| `test_sing_gertrude` | Anna and Ilse (over 60) are in; Elisabeth (54) is not |
| `test_cancelled_request_refused` | "Walk by the Mur" (cancelled) raises `RequestNotFreeError` |
| `test_kitchen_herbert` | Lukas, Tomas and Bernhard are in, Bernhard first; Lena and Katharina (women) are not |
| `test_unknown_request` | an id that does not exist raises `ValueError` |
| `test_scores_valid_for_all_free_requests` | for every open or rescheduled request: scores 0 to 1, best first, ranks 1, 2, 3, ... |
| `test_api_kitchen_200` | API: 200, Bernhard first, every item has the four factors |
| `test_api_missing_404` | API: 404 for an id that does not exist |
| `test_api_cancelled_409` | API: 409 for "Walk by the Mur" |

The tests only read the database (`POST /embed` is not tested). They depend on the test data
in `careconnect_schema.sql`: if you change it, recreate the database and update the tests.
`test_kitchen_herbert` and `test_api_kitchen_200` also depend on the model and the weights
("Bernhard is first"); the other tests only check the filters.

## How the recommender works

`recommend(conn, model, visit_request_id)` answers: "Which volunteers fit this visit request,
best first?" It works in four steps.

### 1. Check the request

The request must exist (otherwise `ValueError`) and its status must be `open` or
`rescheduled`, because only these requests still need a volunteer (otherwise
`RequestNotFreeError`).

### 2. Filters: who may do this visit

A volunteer who fails one filter is not in the list at all. All filters run in one SQL query.

| Filter | Rule |
|---|---|
| Account | `role = 'volunteer'` and `account_status = 'approved'` |
| City | same city as the care recipient |
| Gender | the care recipient's `preferred_volunteer_gender` is `any` or the volunteer's gender |
| Age group | age = year of the visit − `birth_year`: under 30, 30 to 60, over 60; the preference is `any` or this group |
| One visit per day | the volunteer has no other `confirmed` visit on the same day (Europe/Vienna time) |
| Declined | the volunteer has not declined this request (`visit_declines`) |

### 3. Factors: how well the volunteer fits

Each factor is a number from 0 (no fit) to 1 (best fit).

| Factor | Question | How it is calculated |
|---|---|---|
| `familiarity` | Has the volunteer visited this person before? | 1 if there is a `completed` visit with the same care recipient, else 0 |
| `shared_interests` | Do they have something to talk about? | cosine of `volunteers.interests_embedding` and `care_recipients.interests_embedding` |
| `fit_for_task` | Can the volunteer help with what this person and this visit need? | cosine of `volunteers.help_embedding` and a vector made on the fly from the care recipient's `about`, `what_helps`, `must_know` and the request's `title` and `description` |
| `skill_match` | Does the volunteer have the skills the request asks for? | share of the request's skills (`visit_request_skills`) the volunteer has; 1 if the request lists no skills |

**From cosine to 0..1.** Cosine similarities between these texts use only a narrow part of the
range −1..1 (in the test data `cos_help` is between −0.09 and 0.48), so they are scaled:
`(cosine − LOW) / (HIGH − LOW)`, cut to 0..1. An empty embedding gives 0.

- `shared_interests`: LOW = 0.1, HIGH = 0.6 (short interest lists on both sides).
- `fit_for_task`: LOW = 0.0, HIGH = 0.30. These are the 10th and 90th percentile of `cos_help`
  over all approved volunteers × all visit requests in the test data, because a short help
  text compared with a long profile text gives lower cosines.

**Privacy.** `care_recipients.triggers` ("Please avoid") is never read: it is not in any
embedding and not in the text built for `fit_for_task`.

### 4. Score and order

```
score = 0.2 × familiarity + 0.3 × shared_interests + 0.3 × fit_for_task + 0.2 × skill_match
```

The score is calculated from the exact factors and rounded to 3 decimals; the factors in the
output are rounded to 3 decimals too. The list is sorted by score, highest first (same score:
lower user id first).

### Changing the behaviour

Weights, cosine bounds, age limits, the time zone and the allowed statuses are named constants
at the top of `recommend.py` (`W_*`, `COS_*`, `AGE_*`, `TIMEZONE`, `FREE_STATUSES`). After a
change, run the tests. To recalibrate the cosine bounds, look at the `cos_int` and `cos_help`
columns of the output for several requests.
