# CareConnect: UI changes for the React app (workinProgress/)

This list replaces `frontend_changes.md`, which was written for the old SvelteKit frontend.
Each item was checked against the code in `workinProgress/app/*.tsx` and `workinProgress/lib/service.ts`.
The database is `backend/careconnect_schema.sql`. Every UI change must also save to or read from it.

Status:
- **Done**: already works in the React app, nothing to change.
- **To do**: must be changed.
- **Decided**: our earlier decision and the React app disagreed. Artur decided: our decision wins.

## Already done

- Collapsible sidebar with icons (`workinProgress/app/page.tsx`).
- Week navigation with arrows and Today in My visits (`Schedule` in `workinProgress/app/visits.tsx`).
- Badges are calculated, not stored (`Badges` in `workinProgress/app/home.tsx`).
- Upcoming visits count only confirmed visits.
- Emergency contact is split into name and phone.
- Relatives are approved automatically. Accounts to review shows only volunteers and managers.
- "Needs a volunteer" means open or rescheduled (`isOpen`: `open` and `replacement`).
- Edit guidelines screen exists (manager, `Guides`).
- Suggest a request screen exists (manager, `Suggest` in `workinProgress/app/manager.tsx`).
- A volunteer who cancels a confirmed visit must give a reason.
- Status after publishing is "Pending approval".

## Volunteer sign-up and account (`AccountFields`, `Register` in `workinProgress/app/auth.tsx`)

- **To do** Replace "City or area (optional)" with a required **City** dropdown from the `cities` table (`volunteers.city_id`).
- **To do** Add required **Gender** (Female, Male, Other) and **Birth year** (`volunteers.gender`, `volunteers.birth_year`). The recommender filters on them.
- **To do** Split "Skills and interests (optional)" into two fields:
    - **Skills**: checkboxes from the `skills` table (Patience, Music, Reading aloud, Guitar, Singing, Sports, Cooking, Cleaning) → `volunteer_skills`.
    - **Interests**: free text, for example "football, gardening, old cars" → `volunteers.interests`.
      The recommender needs them separately.
- **To do** Add **Motivation** (free text, "Why do you want to volunteer?") → `volunteers.motivation`. It is part of the recommender's help embedding.
- **To do** The same fields appear on the Account page and in Coordination → Accounts to review.

## Person with dementia (`Register` step 3, `Profile` in `workinProgress/app/home.tsx`)

- **To do** Add required **Birth year** (`care_recipients.birth_year`). Where the age is shown, calculate it from the birth year.
- **To do** Replace "City or area" with a **City** dropdown (`care_recipients.city_id`).
- **To do** Map the profile fields to our columns:
    - About → `about`
    - Daily routine → `daily_routine`
    - What helps → `what_helps`
    - What to avoid → `triggers`
    - Interests → rename the label to **Topics they enjoy** → `topics_enjoyed`
    - Add **Anything a volunteer must know?** → `must_know`
- **To do** Add **You are his or her** dropdown: Son, Daughter, Spouse, Grandchild, Other (`care_recipient_relatives.relationship`).
- **To do** Add **Preferred volunteer**: gender (Female, Male, No preference) and age group (Under 30, 30 to 60, Over 60, No preference). Default: No preference (`preferred_volunteer_gender`, `preferred_volunteer_age`).

## Request a visit (`Request` in `workinProgress/app/home.tsx`)

- **To do** Step 1: activities in two groups (`activities.for_whom`):
    - help for the relative: Cleaning the flat, Cooking a meal
    - time with the person: Walk outside, Music, Conversation and coffee, Reading together, Singing together, Exercise
    - plus Something else
- **To do** Step 1: add a required **Title** field (`visit_requests.title`). Now the title is the activity name.
- **To do** Step 1: replace the free text "Skills (optional)" with checkboxes from the `skills` table (`visit_request_skills`).
- **To do** Step 2: "City or area" comes from the person's city and is not typed again. The **Meeting point** is the full address (`meeting_address`).
- **To do** Step 2: only **one visit per day** for the same person (F10). If the date already has a request, show a clear message. Now there is no check.

## Volunteer: task feed, task, suggestions, report (`workinProgress/app/visits.tsx`)

- **To do** Community task feed: add **City** and **Skill** dropdown filters next to Search and Date. Filtering stays in the browser.
- **To do** Accept: one visit **per day** (F10). Now it checks only overlapping times.
- **To do** Decline a suggestion: open a dialog with a **required reason**, saved to `visit_declines`. Show the manager's note from `visit_suggestions.note` on the suggestion.
- **Decided** Meeting address: volunteers and managers see the full address before Accept. Remove the hiding of `address` for volunteers in the view.
- **Decided** Profile before Accept stays hidden (requirement Q1: health notes only for the assigned volunteer). Change the text to "The profile is available after acceptance".
- **Decided** (corrected) **Rescheduled** means only one thing: the relative or the manager changed the visit time and the volunteer lost the slot (`status = rescheduled`, `previous_volunteer_id` = that volunteer, `volunteer_id` empty). The visit stays in that volunteer's list with the label Rescheduled. If it is still free, they (or anyone) can accept it again, and the label becomes Confirmed. In the feed and in "Needs a volunteer" a rescheduled request counts as open.
- **Decided** A volunteer cancelling a visit they took does **not** create "rescheduled". It is our rule "Decline a visit the volunteer already took": the same Decline screen with a required reason (saved to `visit_declines`), then `status = open` and `volunteer_id` empty, no handover notes. His status `replacement` is not used for PostgreSQL visits at all.
- **Decided** Report duration: radio buttons As planned, Shorter, Longer (`visit_reports.duration_result`) instead of "Time spent in minutes". Hours counted use the planned duration of completed visits with a report (view `volunteer_stats`).

## Manager (`workinProgress/app/manager.tsx`, `Review` in `workinProgress/app/visits.tsx`)

- **To do** Decline a request: dialog with a **required reason** (`visit_requests.decline_reason`). The relative sees the reason on the declined request.
- **To do** Suggest: show volunteers ranked by the recommender (`GET /recommendations/{id}` on the FastAPI service, port 8000) with their score, instead of all approved volunteers. If the request is not open (HTTP 409), show the message from the API.
- **To do** Suggest: add an optional **note** for the volunteer (`visit_suggestions.note`).
- **To do** A manager sees only accounts and requests from **their own cities** (`manager_cities`).
- **To do** Only managers with `can_approve_managers` see Approve for a new manager. Now the first manager is approved automatically and every manager can approve.

## Features of the React app that our database does not have

- **Decided** Organisation: static text in the frontend, no table. Remove the edit form and the `office` action; show the details as plain text on Organisation and Contact.
- **Decided** Messages: not in our design. Remove the Messages page and its sidebar item. The Contact page shows the static contact details without a form.
- **Decided** Handover notes: not in our design. Remove the field; the cancelling volunteer gives only the required reason.
- **Decided** Family feedback on a report: not in our design. Remove the form; the family only reads the report.
- **Decided** Login uses `users.password_hash`, which is in our schema. Replace "not-a-real-hash" in the test data with real hashes of one shared test password. Recovery codes are not in our design: remove the recovery screens and the reset flow.