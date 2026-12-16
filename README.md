# CareConnect

CareConnect connects volunteers with people living with dementia. A family member creates a
profile for the person (routine, interests, what helps, what to avoid) and asks for a visit, for
example a walk, music or cooking together. A manager checks the request, and a recommender
suggests the volunteers who fit best: same city, free on that day, with shared interests and the
right skills. The volunteer accepts the visit (the demo sends an SMS), visits the person and
writes a short report that the family can read. All data in this repository is made up.

## Folder structure

```
.
├── README.md        this file
├── web/             the web app: React pages and their server code (TypeScript)
└── backend/         PostgreSQL database (Docker) and the schema with test data
    └── recommender/ the recommender: embeddings and ranking (Python, FastAPI)
```

| Part | Technology | Port |
|---|---|---|
| Web app (`web/`) | React with [vinext](https://github.com/cloudflare/vinext) (Next.js API on Vite); the server code runs in Cloudflare's `workerd` runtime, also locally | 5173 |
| Database (`backend/`) | PostgreSQL 17 with pgvector, in Docker | 5432 |
| Recommender (`backend/recommender/`) | Python 3.12, FastAPI, sentence-transformers | 8000 |

The browser only talks to the web app. The web app's server reads and writes the database and
calls the recommender; the recommender reads the database (and writes only the embeddings).

## Run everything locally

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/),
[Node.js](https://nodejs.org/) 22.13 or newer and Python 3.12 (3.10 or newer should work).
Commands are for Windows PowerShell; on macOS or Linux use `.venv/bin/python` instead of
`.venv\Scripts\python`.

### 1. Database

```
cd backend
docker compose up -d
```

The first start creates the database and runs `careconnect_schema.sql` (all tables and the test
data). Details, reset and a SQL shell: [`backend/README.md`](backend/README.md).

### 2. Embeddings (`embed.py`)

The recommender compares texts as vectors (embeddings). Fill them once after the database is
created:

```
cd backend\recommender
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python embed.py
```

Installing downloads PyTorch, and the first `embed.py` run downloads the model (about 0.6 GB),
so this takes a few minutes the first time.

### 3. Recommender API

In a second terminal, still in `backend\recommender`:

```
.venv\Scripts\python -m uvicorn api:app
```

It runs on http://127.0.0.1:8000 (API docs: http://127.0.0.1:8000/docs). Keep it running.

### 4. Web app

In a third terminal:

```
cd web
copy .env.example .env
npm install
npm run dev
```

Open http://localhost:5173. The settings in `web/.env`:

| Variable | Default in `.env.example` | What it is |
|---|---|---|
| `DATABASE_URL` | the Docker database | PostgreSQL connection |
| `RECOMMENDER_URL` | `http://127.0.0.1:8000` | the recommender API |
| `SMS_GATEWAY_URL`, `SMS_GATEWAY_USER`, `SMS_GATEWAY_PASSWORD`, `SMS_TO` | empty | the SMS demo (see below); empty = no SMS |

`.env` is git-ignored; only `.env.example` is committed. The recommender uses the Docker
database by default; set `DATABASE_URL` in its environment to use another one.

### 5. Tests

| Where | Command | Needs |
|---|---|---|
| `web/` | `npm test` | the database (tests run in transactions that are rolled back) |
| `web/` | `npm run build`, `npx tsc --noEmit`, `npm run lint` | nothing |
| `backend/recommender/` | `.venv\Scripts\python -m pytest -v` | the database with embeddings (step 2) |

The web tests do not need the recommender or a phone: they start small fake servers instead.

## Online version

URL: **https://careconnect-ryb2.onrender.com**

The web app runs on Render (free plan), the database on Neon (free plan, Frankfurt).
It is a demo with made-up data: the test accounts below work online too, everybody can change the
data, and **nobody should enter real personal data**.

Switched off online:

| What | Why | What you see instead |
|---|---|---|
| Recommender | it needs a Python server with a 0.6 GB model, which the free plans do not offer | Suggest shows "Recommendations are unavailable" and a list of all available volunteers |
| SMS | the Android phone that sends them is only reachable in our own Wi-Fi | accepting a visit works, no SMS is sent |

After 15 minutes without visitors Render puts the app to sleep. The next visit wakes it up, which
takes about one minute, so open the page a few minutes before a presentation.

### Reset the online demo data

If somebody changed or deleted the demo data, run this in `web/`:

```
npm run reset:online
```

It **deletes everything in the online database**, loads `backend/careconnect_schema.sql` again and
moves the visits that need a volunteer to the end of January 2027. Everybody is signed out. It
needs the git-ignored file `web/.env.online` with Neon's address (connection pooling **off**, without
`&channel_binding=require`):

```
DATABASE_URL_DIRECT=postgresql://...neon.tech/...?sslmode=require
```

### Deploy a new version

Render builds the app from GitHub. Settings of the web service:

| Setting | Value |
|---|---|
| Root directory | `web` |
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `cd dist/server && npx wrangler dev --config wrangler.json --local --ip 0.0.0.0 --port $PORT` |
| `DATABASE_URL` | Neon's address with connection pooling **on**, without `&channel_binding=require` |
| `CLOUDFLARE_INCLUDE_PROCESS_ENV` | `true` (the server reads the variables above) |
| `WRANGLER_SEND_METRICS` | `false` |

The database address is only stored in Render, never in git. The start command uses Cloudflare's local
development server, which is fine for this demo but not meant for real production use.

We tried Cloudflare Workers first. Its free plan allows 10 ms of CPU time per request, and signing in
needs about 35 ms because of the password hash, so many requests failed with Error 1102.

## Test accounts

Every test user has the password **`careconnect123`** (test data only).

| Role | Name | Email | Notes |
|---|---|---|---|
| Manager | Sabine Mayrhofer | sabine.mayrhofer@example.com | Vienna; may approve new managers |
| Manager | Katrin Lehner | katrin.lehner@example.com | Linz and Graz |
| Manager | Julia Berger | julia.berger@example.com | waiting for approval (Sabine can approve her) |
| Volunteer | Jonas Bauer | jonas.bauer@example.com | Linz |
| Volunteer | Hanna Leitner | hanna.leitner@example.com | Linz |
| Volunteer | Petra Lang | petra.lang@example.com | Linz |
| Volunteer | Bernhard Koller | bernhard.koller@example.com | Graz |
| Volunteer | Anna Wolf | anna.wolf@example.com | Vienna |
| Volunteer | Sarah Eder | sarah.eder@example.com | Linz, waiting for approval (Katrin) |
| Volunteer | David Horvath | david.horvath@example.com | Vienna, waiting for approval (Sabine) |
| Family member | Claudia Schwarz | claudia.schwarz@example.com | daughter of Maria Schwarz (Linz) |
| Family member | Alexander Gruber | alexander.gruber@example.com | family of Herbert Gruber (Graz) |

More volunteers and family members are in part 2 of `backend/careconnect_schema.sql`.
A manager only sees the cities they are responsible for.

## The recommender in short

When a manager opens **Suggest** for a request, the web app's server calls
`GET /recommendations/{id}` on the recommender (never the browser) and shows the volunteers in
its order, with the score and the four factors in plain words.

1. **Filters** (a volunteer who fails one is not listed): approved account, same city as the
   person, the person's preferred gender and age group, no other confirmed visit on that day,
   has not declined this request.
2. **Four factors**, each from 0 to 1:
   - `familiarity`: has visited this person before (1 or 0);
   - `shared_interests`: the volunteer's interests compared with the person's favourite topics
     (embeddings);
   - `fit_for_task`: the volunteer's skills and motivation compared with the person's profile and
     the request (embeddings);
   - `skill_match`: share of the requested skills the volunteer has.
3. **Score** = 0.2 × familiarity + 0.3 × shared_interests + 0.3 × fit_for_task + 0.2 × skill_match,
   highest first.

The formula, the weights and the limits are named constants at the top of
[`backend/recommender/recommend.py`](backend/recommender/recommend.py); the full explanation is
in [`backend/recommender/README.md`](backend/recommender/README.md). What the person should not
be confronted with ("Please avoid") is never used. When a profile text changes, the web app
empties its embedding and calls `POST /embed`. If the recommender is not running, the app still
works: saving succeeds and Suggest shows "Recommendations are unavailable".

## SMS demo

When a volunteer accepts a visit, the web app sends one SMS, for example:
`CareConnect: Hanna Leitner accepted 'Read the paper in a cafe' on Sat 19 Dec, 10:00.`

It uses an Android phone with the app
[SMS Gateway for Android](https://sms-gate.app/) in **Local Server** mode: the phone itself
sends the SMS, so no SMS provider or paid account is needed.

1. Install the app on an Android phone, start Local Server mode and note the address, user and
   password it shows.
2. Put the phone and your computer on the same Wi-Fi.
3. Fill the four `SMS_*` variables in `web/.env` and restart `npm run dev`.

The SMS goes **only to `SMS_TO`**, a number you choose (for example your own phone). It never
uses phone numbers from the database: the test data contains made-up numbers that may belong to
real people, and a demo must not send messages to strangers. Without the variables, or when the
phone cannot be reached, the app only writes a line to the log and the visit is accepted anyway.
The phone must be reachable from the web app's server, so this works on a local network, not
from a hosted server.
