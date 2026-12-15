# Technical Test 2: performance

Runs the **production build** on this computer against a separate database, `careconnect_perf`.
The normal `careconnect` database is not used. The results show local speed, not Cloudflare hosting.

| File | What it is |
|---|---|
| `seed.mjs` | creates `careconnect_perf` again from zero and fills it with made-up data |
| `volunteer.js` | k6 test: sign in, task feed, My visits, submit a report (1, 10, 50 users) |

## 1. Prepare

The database container must be running (`docker compose up -d` in `backend/`).

```
node perf/seed.mjs
```

Every run deletes and recreates `careconnect_perf`. Run it again before each full k6 run,
because every report uses up one past visit. If the app is running, it can stay running.

Create `web/.env.perf` once (it is git-ignored):

```
DATABASE_URL=postgres://careconnect:careconnect@localhost:5432/careconnect_perf
RECOMMENDER_URL=http://127.0.0.1:9
SMS_GATEWAY_URL=
SMS_GATEWAY_USER=
SMS_GATEWAY_PASSWORD=
SMS_TO=
```

Nothing runs on port 9: the real recommender may write to the normal database.

## 2. Start the production build

In `web/`:

```
npm run build
npm run start:perf
```

- Community Task Feed: http://localhost:8787/#feed
- My Visits: http://localhost:8787/#schedule

Sign in as `jonas.bauer@example.com` / `careconnect123` (about 350 visits).
Back to the normal database: Ctrl+C, then `npm start` (production build) or `npm run dev`.

## 3. k6

```
winget install --id GrafanaLabs.k6 -e
```

Open a new terminal in the repository root:

```
k6 run -e QUICK=1 perf/volunteer.js
node perf/seed.mjs
k6 run perf/volunteer.js
```

The first line is a short check (about 3 minutes), the last one the full test (about 7 minutes).
Between the levels k6 waits, so they never overlap. The table at the end shows average, p95 and error
rate; a row fails when p95 is 3000 ms or more, or 1% or more of the requests fail.

In the browser, changing between the feed and My Visits sends no request: both pages use the
same `GET /api/care`. The k6 test loads it for each page, so it is stricter than real use.
