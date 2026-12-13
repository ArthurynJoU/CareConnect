# CareConnect

Built with SvelteKit, TypeScript, Tailwind CSS (with typography plugin), ESLint, Prettier, and the Vercel adapter. Scaffolded with [`sv`](https://github.com/sveltejs/cli):

```sh
npx sv@1.8.0 create --template minimal --types ts --add prettier eslint tailwindcss="plugins:typography" sveltekit-adapter="adapter:vercel" --install npm careConnect
```

## Developing

Install dependencies and start a development server:

```sh
npm install
npm run dev

# or start the server and open the app in a new browser tab
npm run dev -- --open
```

## Local database

The volunteer pages read from PostgreSQL. Start the local database (needs Docker) and copy the settings once:

```sh
cd ../backend && docker compose up -d   # creates the tables and test data on first start
cd ../frontend && cp .env.example .env  # DATABASE_URL and DEMO_VOLUNTEER_EMAIL
```

There is no login yet: the volunteer pages show the volunteer in `DEMO_VOLUNTEER_EMAIL` (default Jonas Bauer). `npm run test` runs the tests against this database; each test is rolled back, so the data stays as it was.

## Demo SMS on Accept

Pressing **Accept** (dashboard) or **Accept visit** (task page) sends an SMS through an Android phone. This only works locally, under `npm run dev`; without the env vars the SMS is skipped and the flow still works.

1. Install [SMS Gateway for Android](https://sms-gate.app) (capcom6) on the phone, grant SMS permission, turn on **Local Server** and tap **Start**.
2. In `frontend/.env` (copied from `.env.example`), fill in the Local Server address, username and password, plus the number to send to (`SMS_TO`).
3. Put the laptop and the phone on the same Wi-Fi (or the phone's hotspot) and restart `npm run dev`.

Troubleshooting: a `401` in the server log means wrong credentials. If nothing is logged but no SMS arrives, the phone failed to send it; check the app's message log. A SIM in roaming may not send plain SMS even when RCS chat works.

## Scripts

| Command           | Description                                   |
| ----------------- | --------------------------------------------- |
| `npm run dev`     | Start the dev server                          |
| `npm run build`   | Create a production build                     |
| `npm run preview` | Preview the production build                  |
| `npm run check`   | Type-check with `svelte-check`                |
| `npm run lint`    | Check formatting (Prettier) and lint (ESLint) |
| `npm run format`  | Format all files with Prettier                |

## Adding features

Add integrations with `sv add`:

```sh
npx sv add
```
