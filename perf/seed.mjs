// Creates the performance test database careconnect_perf in the careconnect-db container.
// Run from anywhere:  node perf/seed.mjs
//
// It DROPS and recreates careconnect_perf, loads backend/careconnect_schema.sql and adds made-up
// data. The name is fixed here on purpose: the normal database "careconnect" is never opened.
// The random numbers have a fixed seed and dates are relative to today.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const DB = "careconnect_perf";
const RECIPIENTS = 300; // totals, including the people from the schema's test data
const VOLUNTEERS = 100;
const VISITS = 4000; // without the extra visits for k6
const K6_ACCOUNTS = 50; // perf.k6-01@example.com ... perf.k6-50@example.com
const K6_VISITS = 60; // past visits without a report, per k6 account (one per day)

function psql(db, input, ...args) {
  return execFileSync(
    "docker",
    ["exec", "-i", "careconnect-db", "psql", "-U", "careconnect", "-d", db, "-X", "-q",
      "-v", "ON_ERROR_STOP=1", ...args],
    { input, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["pipe", "pipe", "inherit"] },
  );
}
/** Rows of a query as objects. */
const query = (sql) =>
  JSON.parse(psql(DB, `SELECT COALESCE(json_agg(q), '[]') FROM (${sql}) q;`, "-At"));

// ---------- random helpers (mulberry32, always the same sequence) ----------
let state = 20261215;
function random() {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (min, max) => min + Math.floor(random() * (max - min + 1));
const pick = (list) => list[int(0, list.length - 1)];
/** pickWeighted({ open: 2, done: 8 }) -> "done" in 80 % of the calls */
function pickWeighted(weights) {
  let r = random() * Object.values(weights).reduce((a, b) => a + b, 0);
  for (const [key, w] of Object.entries(weights)) if ((r -= w) < 0) return key;
  return Object.keys(weights)[0];
}
const pad = (n, size = 2) => String(n).padStart(size, "0");

// ---------- dates: whole days from today in Vienna ----------
const todayVienna = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vienna" }).format(new Date());
const dayMs = 86400000;
const dateOf = (offset) =>
  new Date(Date.parse(todayVienna + "T00:00:00Z") + offset * dayMs).toISOString().slice(0, 10);
const offsetOf = (date) => Math.round((Date.parse(date) - Date.parse(todayVienna)) / dayMs);

// ---------- made-up texts ----------
const firstNames = {
  female: ["Maria", "Eva", "Johanna", "Christine", "Elfriede", "Theresa", "Sophie", "Martina", "Birgit", "Laura", "Klara", "Ines"],
  male: ["Karl", "Johann", "Michael", "Georg", "Matthias", "Leopold", "Florian", "Andreas", "Paul", "Simon", "Rudolf", "Felix"],
};
const lastNames = ["Aigner", "Binder", "Dorfer", "Egger", "Fischer", "Grabner", "Haider", "Jung", "Kainz", "Lechner", "Maier", "Neubauer", "Ortner", "Pfeiffer", "Reiter", "Schuster", "Thaler", "Unger", "Vogl", "Winkler", "Zauner"];
const topics = ["old films", "gardening", "folk music", "football", "trains", "baking", "birds", "hiking", "card games", "local history", "dancing", "old cars"];
const motivations = [
  "I have time during the week and like to talk with older people.",
  "My grandfather had dementia and I know how much a visit can help.",
  "I want to do something useful in my city.",
];
const streets = { Linz: ["4020", "4040"], Graz: ["8010", "8020"], Vienna: ["1030", "1100"] };
const tasks = {
  "Walk outside": ["Walk in the park", "A slow walk with a break on a bench. Please bring a warm jacket."],
  Music: ["Listen to old records", "The record player is in the living room. Waltzes are the favourite."],
  "Conversation and coffee": ["Coffee and a chat", "There is cake in the kitchen. Old photos are a good start for a talk."],
  "Reading together": ["Read the newspaper", "Please read slowly and talk about the pictures."],
  "Singing together": ["Sing old songs", "The song book is on the shelf next to the window."],
  Exercise: ["Light exercises", "Simple exercises on a chair, about twenty minutes, then a rest."],
  "Cleaning the flat": ["Clean the kitchen", "Cleaning things are under the sink. The bathroom is not necessary."],
  "Cooking a meal": ["Cook lunch", "Something simple like soup. All ingredients are in the fridge."],
  "Something else": ["Help with the post", "Open the letters together and sort them into two piles."],
};
const reportNotes = [
  "We had a good time. Everything went as planned and the mood was calm.",
  "We talked a lot about the past. After an hour a break was needed.",
  "A little tired today, so we did less than planned. Next time the morning is better.",
  "We laughed a lot. The old photos worked very well again.",
];
const topicList = () => [...new Set([pick(topics), pick(topics), pick(topics)])].join(", ");
const address = (city) => `Testgasse ${int(1, 180)}, ${pick(streets[city])} ${city === "Vienna" ? "Wien" : city}`;

// ---------- 1. empty database + our schema and its test data ----------
console.log(`Creating ${DB} ...`);
psql("postgres", "", "-c", `DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`, "-c", `CREATE DATABASE ${DB}`);
psql(DB, readFileSync(new URL("../backend/careconnect_schema.sql", import.meta.url), "utf8").replace(/^\uFEFF/, ""));

const cities = query("SELECT id, name FROM cities ORDER BY id");
const activities = query("SELECT id, name FROM activities ORDER BY id");
const skills = query("SELECT id FROM skills ORDER BY id").map((s) => s.id);
const [{ password_hash: passwordHash }] = query("SELECT password_hash FROM users WHERE email = 'jonas.bauer@example.com'");
const managerOf = Object.fromEntries(
  query("SELECT city_id, min(manager_id) AS id FROM manager_cities GROUP BY city_id").map((m) => [m.city_id, m.id]));
const volunteers = query(`SELECT u.id, u.email, v.city_id AS city FROM users u JOIN volunteers v ON v.user_id = u.id
  WHERE u.account_status = 'approved' ORDER BY u.id`);
const recipients = query(`SELECT cr.id, cr.city_id AS city, min(r.relative_id) AS relative,
    (SELECT min(meeting_address) FROM visit_requests WHERE care_recipient_id = cr.id) AS address
  FROM care_recipients cr JOIN care_recipient_relatives r ON r.care_recipient_id = cr.id GROUP BY cr.id ORDER BY cr.id`);
const existing = query(`SELECT id, care_recipient_id AS recipient, volunteer_id AS volunteer,
    (starts_at AT TIME ZONE 'Europe/Vienna')::date AS day FROM visit_requests`);
const [have] = query(`SELECT (SELECT count(*) FROM volunteers) AS volunteers,
    (SELECT count(*) FROM care_recipients) AS recipients, (SELECT max(id) FROM users) AS "user",
    (SELECT max(id) FROM care_recipients) AS recipient, (SELECT max(id) FROM visit_requests) AS visit`);
const next = { user: have.user, recipient: have.recipient, visit: have.visit };

// ---------- 2. people ----------
const rows = { users: [], volunteers: [], volunteer_skills: [], relatives: [], care_recipients: [],
  care_recipient_relatives: [], visit_requests: [], visit_request_skills: [], visit_reports: [],
  visit_declines: [], visit_suggestions: [] };

function addUser(role, name, email) {
  const id = ++next.user;
  const joined = dateOf(-int(400, 700));
  rows.users.push([id, role, name, email, `+43 000 ${pad(id, 7)}`, passwordHash, joined, "approved", joined]);
  return id;
}
const k6Accounts = [];
for (let i = 0; i < VOLUNTEERS - have.volunteers; i++) {
  const gender = pick(["female", "male"]);
  const city = cities[i % cities.length];
  const k6 = i < K6_ACCOUNTS;
  const email = k6 ? `perf.k6-${pad(i + 1)}@example.com` : `perf.volunteer-${pad(i + 1)}@example.com`;
  const id = addUser("volunteer", `${pick(firstNames[gender])} ${pick(lastNames)}`, email);
  rows.volunteers.push([id, managerOf[city.id], city.id, gender, int(1950, 2006), topicList(), pick(motivations)]);
  for (const s of new Set([pick(skills), pick(skills)])) rows.volunteer_skills.push([id, s]);
  const volunteer = { id, email, city: city.id };
  volunteers.push(volunteer);
  if (k6) k6Accounts.push(volunteer);
}
for (let i = 0; i < RECIPIENTS - have.recipients; i++) {
  const city = cities[i % cities.length];
  const last = pick(lastNames);
  const relativeName = `${pick(firstNames[pick(["female", "male"])])} ${last}`;
  const relative = addUser("relative", relativeName, `perf.relative-${pad(i + 1, 3)}@example.com`);
  rows.relatives.push([relative]);
  const id = ++next.recipient;
  rows.care_recipients.push([id, `${pick(firstNames[pick(["female", "male"])])} ${last}`, int(1932, 1955), city.id,
    "Lived in the same flat for many years and likes to tell stories about work and family.",
    "Breakfast at 8, a short rest after lunch, television in the evening.",
    "A calm voice, short sentences and familiar music.", "Loud noise and many questions at once.",
    topicList(), random() < 0.4 ? "Walks with a stick and hears better on the right side." : null,
    pickWeighted({ any: 7, female: 2, male: 1 }), pickWeighted({ any: 7, "30_to_60": 1, over_60: 1, under_30: 1 }),
    relativeName, `+43 000 ${pad(relative, 7)}`]);
  rows.care_recipient_relatives.push([id, relative, pick(["son", "daughter", "spouse", "grandchild", "other"])]);
  recipients.push({ id, city: city.id, relative, address: address(city.name) });
}
const inCity = (list, city) => list.filter((x) => x.city === city);
const recipientsIn = Object.fromEntries(cities.map((c) => [c.id, inCity(recipients, c.id)]));
const volunteersIn = Object.fromEntries(cities.map((c) => [c.id, inCity(volunteers, c.id)]));

// ---------- 3. visits ----------
// Stricter than the two unique indexes: never two visits on one day for a person or a volunteer.
const busy = new Set();
const key = (kind, id, offset) => `${kind}${id}/${offset}`;
for (const v of existing) {
  busy.add(key("r", v.recipient, offsetOf(v.day)));
  if (v.volunteer) busy.add(key("v", v.volunteer, offsetOf(v.day)));
}
/** Adds one visit; returns false when the person or the volunteer already has one on this day. */
function addVisit(offset, status, recipient, volunteer) {
  const takes = status === "confirmed" || status === "completed";
  if (busy.has(key("r", recipient.id, offset)) || (takes && busy.has(key("v", volunteer.id, offset)))) return false;
  busy.add(key("r", recipient.id, offset));
  if (takes) busy.add(key("v", volunteer.id, offset));

  const id = ++next.visit;
  const activity = pick(activities);
  const [title, description] = tasks[activity.name] ?? tasks["Something else"];
  const minutes = pick([45, 60, 60, 90, 120]);
  const hour = int(8, 17);
  const start = `${dateOf(offset)} ${pad(hour)}:${pick(["00", "30"])} Europe/Vienna`;
  const created = dateOf(Math.min(offset, 0) - int(3, 20));
  rows.visit_requests.push([id, recipient.id, recipient.relative, title, activity.id,
    random() < 0.75 ? description : null, start, minutes, recipient.address ?? "Testgasse 1", status,
    status === "declined" ? "The time is not possible. Please choose another day." : null,
    takes ? volunteer.id : null, status === "rescheduled" ? volunteer.id : null, created]);
  for (const s of new Set(Array.from({ length: int(0, 2) }, () => pick(skills)))) rows.visit_request_skills.push([id, s]);
  if (status === "completed")
    rows.visit_reports.push([id, pickWeighted({ positive: 7, mixed: 2, challenging: 1 }),
      pickWeighted({ as_planned: 7, shorter: 1, longer: 2 }), random() < 0.7 ? pick(reportNotes) : null,
      `${dateOf(offset)} 21:00 Europe/Vienna`]);
  if (status === "open" && offset > 0) {
    if (random() < 0.15) rows.visit_declines.push([id, volunteer.id, "I am not in the city on this day."]);
    else if (random() < 0.2) rows.visit_suggestions.push([managerOf[recipient.city], volunteer.id, id, "This could be a good visit for you."]);
  }
  return true;
}
function must(count, attempt) {
  let done = 0;
  for (let tries = 0; done < count; tries++) {
    if (tries > count * 200) throw new Error("Not enough free days for the visits.");
    if (attempt(done)) done++;
  }
}

// 3a. k6 accounts: one past visit without a report on each of the last K6_VISITS days,
//     with 5 regular people per account, so nobody has two visits on one day.
const seenInCity = {};
for (const account of k6Accounts) {
  const n = (seenInCity[account.city] = (seenInCity[account.city] ?? -1) + 1);
  for (let d = 1; d <= K6_VISITS; d++) {
    const person = recipientsIn[account.city].at(-(1 + n * 5 + (d % 5)));
    if (!addVisit(-d, "confirmed", person, account)) throw new Error("k6 visit collides on day -" + d);
  }
}
const extra = rows.visit_requests.length;

// 3b. Test volunteers with a long history: [completed, waiting for a report, upcoming]
const longHistory = {
  "jonas.bauer@example.com": [325, 10, 10], "hanna.leitner@example.com": [195, 3, 6],
  "lukas.steiner@example.com": [195, 3, 6], "lena.gruber@example.com": [195, 3, 6], "anna.wolf@example.com": [195, 3, 6],
};
for (const [email, [completed, due, upcoming]] of Object.entries(longHistory)) {
  const v = volunteers.find((x) => x.email === email);
  const regulars = recipientsIn[v.city].slice(0, 25);
  must(due, () => addVisit(-int(1, 25), "confirmed", pick(regulars), v));
  must(completed, () => addVisit(-int(1, 365), "completed", pick(regulars), v));
  must(upcoming, () => addVisit(int(1, 60), "confirmed", pick(regulars), v));
}

// 3c. Everybody else, until there are VISITS visits (the schema's own visits count too)
must(VISITS - existing.length - (rows.visit_requests.length - extra), () => {
  const future = random() < 0.2;
  const offset = future ? int(1, 60) : -int(1, 365);
  const status = future
    ? pickWeighted({ open: 45, rescheduled: 6, confirmed: 29, pending_approval: 10, cancelled: 6, declined: 4 })
    : pickWeighted({ completed: 82, cancelled: 9, declined: 5, confirmed: 2, open: 2 });
  const person = pick(recipients);
  return addVisit(offset, status, person, pick(volunteersIn[person.city]));
});

// ---------- 4. save everything in one transaction ----------
const columns = {
  users: "id, role, full_name, email, phone, password_hash, consent_at, account_status, created_at",
  volunteers: "user_id, manager_id, city_id, gender, birth_year, interests, motivation",
  volunteer_skills: "volunteer_id, skill_id",
  relatives: "user_id",
  care_recipients: "id, full_name, birth_year, city_id, about, daily_routine, what_helps, triggers, topics_enjoyed, must_know, preferred_volunteer_gender, preferred_volunteer_age, emergency_name, emergency_phone",
  care_recipient_relatives: "care_recipient_id, relative_id, relationship",
  visit_requests: "id, care_recipient_id, created_by, title, activity_id, description, starts_at, duration_minutes, meeting_address, status, decline_reason, volunteer_id, previous_volunteer_id, created_at",
  visit_request_skills: "visit_request_id, skill_id",
  visit_reports: "visit_request_id, impression, duration_result, notes, created_at",
  visit_declines: "visit_request_id, volunteer_id, reason",
  visit_suggestions: "manager_id, volunteer_id, visit_request_id, note",
};
// The texts above contain no tabs, line breaks or backslashes, so COPY needs no escaping.
const copy = Object.entries(columns).map(([table, cols]) =>
  `COPY ${table} (${cols}) FROM stdin;\n` +
  rows[table].map((r) => r.map((v) => v ?? "\\N").join("\t") + "\n").join("") + "\\.\n");
psql(DB, [
  "BEGIN;\n", ...copy,
  // These volunteers now have a year of visits, so they joined before it.
  `UPDATE users SET created_at = now() - interval '13 months', consent_at = now() - interval '13 months'
   WHERE email IN (${Object.keys(longHistory).map((e) => `'${e}'`).join(", ")});\n`,
  ...["users", "care_recipients", "visit_requests"].map((t) =>
    `SELECT setval(pg_get_serial_sequence('${t}', 'id'), (SELECT max(id) FROM ${t}));\n`),
  "COMMIT;\nANALYZE;\n",
].join(""), "-o", "/dev/null");

// ---------- 5. summary ----------
console.log(psql(DB, `
SELECT (SELECT count(*) FROM care_recipients) AS recipients, (SELECT count(*) FROM relatives) AS relatives,
       (SELECT count(*) FROM volunteers) AS volunteers, (SELECT count(*) FROM visit_requests) AS visits,
       (SELECT count(*) FROM visit_reports) AS reports;
SELECT status, count(*) AS visits, count(*) FILTER (WHERE starts_at > now()) AS in_the_future
FROM visit_requests GROUP BY status ORDER BY 2 DESC;
SELECT u.email, count(*) AS visits, count(*) FILTER (WHERE r.status = 'completed') AS completed,
       count(*) FILTER (WHERE r.status = 'confirmed' AND r.starts_at < now()) AS needs_a_report
FROM visit_requests r JOIN users u ON u.id = r.volunteer_id
WHERE u.email IN ('jonas.bauer@example.com', 'hanna.leitner@example.com', 'perf.k6-01@example.com', 'perf.k6-50@example.com')
GROUP BY u.email ORDER BY 2 DESC;`));
console.log(`Done. ${VISITS} normal visits + ${extra} past visits for the k6 accounts.`);
