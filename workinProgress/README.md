# CareConnect

A private web app for organising volunteer visits. The React front end uses TypeScript, Inter, Lucide and the desktop CareConnect design. The API runs in a Cloudflare Worker with D1 storage.

## Local development

Use Node.js 22.13 or later with npm. From the project directory, install dependencies and build once to prepare the local database configuration.

```sh
npm ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_new_brother_voodoo.sql
npm run dev
```

Run the migration only once per new local database. Open the URL printed by the development server. Run `npm test` for workflow tests and `npx tsc --noEmit` for type checks.

## First use

1. Create a manager account. The first manager is approved automatically. Save the recovery code shown after registration.
2. Sign out and create a family account to add a person and request a visit. You can add the person later.
3. Create a volunteer account with a different email address.
4. Sign in as the manager. Under Coordination, approve the volunteer and review the request. You can also suggest the visit to the volunteer.
5. The volunteer can accept an open visit. After it ends, the volunteer can submit a report. The family can read it and respond.

The sidebar button switches between text labels and icons. Select the account name to change details, switch themes, download records, replace a recovery code or delete the account.

## Data and access

The hosted app uses the authenticated site owner as the workspace boundary. Multiple CareConnect accounts can share that owner's workspace. A local development workspace is available without the hosting identity. A production deployment requires the host's authenticated identity and the DB binding.

The workspace starts empty. Managers can add contact details and edit guidelines. Messages and suggestions stay in the app. Password resets use single-use recovery codes. No email or SMS service is connected.

This implementation is for private evaluation with non-sensitive data. Each owner's records are stored together in one revision-checked D1 row. Separate tables, access auditing, retention policies, abuse protection and an independent privacy and security review would be appropriate before using it with real care records.
