# CareConnect web app

The React pages and their server code. How to start the whole project (database, recommender,
this app) and the test accounts: see the [root README](../README.md).

## Commands

Run in this folder, with Node.js 22.13 or newer:

| Command | What it does |
|---|---|
| `npm install` | installs the packages |
| `npm run dev` | development server on http://localhost:5173 |
| `npm test` | tests against the local database (`DATABASE_URL` from `.env`) |
| `npm run build` | production build into `dist/` |
| `npm start` | runs the build locally with `wrangler dev` |
| `npm run deploy` | builds and uploads the online version (see the [root README](../README.md#online-version)) |
| `npm run reset:online` | resets the online demo data in Neon |
| `npm run lint`, `npx tsc --noEmit` | lint and type check |

Settings are read from `.env` (copy `.env.example`): `DATABASE_URL`, `RECOMMENDER_URL` and the
four `SMS_*` variables. `.env` is git-ignored.

## Where the code is

```
app/
  page.tsx, ui.tsx         navigation between screens and the shared components (Field, Btn, Card, ...)
  auth.tsx                 sign in, sign up
  home.tsx                 dashboard, people and their profiles, request a visit
  visits.tsx               visit details, task feed, decline, report, schedule, reports
  manager.tsx              coordination, suggest (recommender), organisation
  general.tsx              about, guidelines, account, contact, emergency, privacy
  api/care/route.ts        the only API route: GET = current view, POST = one action
lib/
  model.ts                 the data shapes the pages use (View, Visit, Member, ...)
  pg/client.ts             one PostgreSQL connection per request
  pg/common.ts             login, ids, form rules, shared reads
  pg/volunteer.ts          everything a volunteer sees and does
  pg/relative.ts           everything a family member sees and does
  pg/manager.ts            everything a manager sees and does
  pg/session.ts            login sessions (sessions table, only the token's hash is stored)
  pg/password.ts           password hashing (PBKDF2-SHA-256)
  pg/recommender.ts        GET /recommendations/{id} on the recommender
  pg/embed.ts              POST /embed on the recommender after a profile text changes
  pg/sms.ts                the SMS after a volunteer accepts a visit
components/ui/             four shadcn components used by app/ui.tsx
tests/                     node:test files, one per role plus sessions and SMS
worker/index.ts            the server entry
```

The pages get the whole screen state from `GET /api/care` (a `View` object) and send every
change as `POST /api/care` with `{ action, body }`. The route checks the session cookie, finds the
user's role and passes the action to `lib/pg/volunteer.ts`, `relative.ts` or `manager.ts`.
Each action runs in one database transaction. After the commit the route calls the recommender's
`/embed` or sends the SMS when the action asks for it, so a failure there never undoes a save.

## Runtime and hosting

The server code runs in Cloudflare's `workerd` runtime (the Cloudflare Vite plugin), also with
`npm run dev`. Because of this it reads settings with `import { env } from "cloudflare:workers"`
and opens one database connection per request. `npm run build` produces a Cloudflare Worker
(`dist/server`). To run it as a plain Node.js server instead, the Cloudflare plugin would be
replaced by vinext's Node output (`output: "standalone"` in `next.config.ts`) and the two
`cloudflare:workers` imports (`app/api/care/route.ts`, `lib/pg/client.ts`) by `process.env`;
this is not done or tested yet.
