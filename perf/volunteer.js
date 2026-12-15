// Technical Test 2: a volunteer signs in, opens the task feed, opens My visits and submits a
// report, with 1, 10 and 50 virtual users one after the other. See perf/README.md.
//   k6 run perf/volunteer.js              full test (run `node perf/seed.mjs` before it)
//   k6 run -e QUICK=1 perf/volunteer.js   short check that everything works
import http from "k6/http";
import exec from "k6/execution";
import { check, sleep } from "k6";
import { Rate } from "k6/metrics";

const BASE = __ENV.BASE_URL || "http://127.0.0.1:8787";
const QUICK = Boolean(__ENV.QUICK);
const ACCOUNTS = 50; // perf.k6-01 ... perf.k6-50, made by seed.mjs with 60 past visits each
const STEPS = ["sign_in", "task_feed", "my_visits", "submit_report"];
const LEVELS = [
  { name: "users_01", vus: 1, iterations: QUICK ? 1 : 30, minutes: QUICK ? 1 : 3 },
  { name: "users_10", vus: 10, iterations: QUICK ? 1 : 15, minutes: QUICK ? 1 : 2 },
  { name: "users_50", vus: 50, iterations: QUICK ? 1 : 10, minutes: QUICK ? 1 : 4 },
];

const scenarios = {};
const thresholds = { step_errors: ["rate<0.01"] };
let start = 0;
for (const { name, vus, iterations, minutes } of LEVELS) {
  scenarios[name] = {
    executor: "per-vu-iterations", vus, iterations,
    startTime: start + "s", maxDuration: minutes + "m", gracefulStop: "10s",
  };
  // The next level starts only after this time, so levels never overlap and k6 needs at most
  // 50 virtual users: each one has its own account.
  start += minutes * 60 + 15;
  for (const step of STEPS) {
    thresholds[`http_req_duration{scenario:${name},name:${step}}`] = ["p(95)<3000"];
    thresholds[`step_errors{scenario:${name},name:${step}}`] = ["rate<0.01"];
  }
}
export const options = { scenarios, thresholds, summaryTrendStats: ["avg", "p(95)", "max", "count"] };

// A step also counts as an error when the answer is 200 but the content is wrong.
const stepErrors = new Rate("step_errors");

/** One request. `good` checks the parsed answer. Returns the answer, or undefined on an error. */
function step(name, cookie, action, body, good) {
  const params = {
    tags: { name },
    headers: { "Content-Type": "application/json", Cookie: cookie },
    // The production cookie is "Secure", so k6 would not send it over http://. The script sends
    // the Cookie header itself; a new empty jar stops k6 from adding a second one.
    jar: new http.CookieJar(),
    timeout: "30s",
  };
  const res = action
    ? http.post(`${BASE}/api/care`, JSON.stringify({ action, body }), params)
    : http.get(`${BASE}/api/care`, params);
  let data;
  try {
    data = res.json();
  } catch {
    data = undefined;
  }
  const ok = check(res, { [name]: () => res.status === 200 && Boolean(data && good(data)) }, { name });
  stepErrors.add(!ok, { name });
  if (!ok) console.error(`${name}: status ${res.status} ${String(res.body || res.error).slice(0, 150)}`);
  return ok ? { data, res } : undefined;
}
const pause = () => sleep(0.5 + Math.random());

export default function () {
  const number = ((exec.vu.idInTest - 1) % ACCOUNTS) + 1;
  const email = `perf.k6-${String(number).padStart(2, "0")}@example.com`;
  const signedIn = (d) => Boolean(d.view.me && d.view.me.email === email);

  const login = step("sign_in", "", "login", { email, password: "careconnect123" }, signedIn);
  if (!login) return pause();
  const cookie = "care_session=" + login.res.cookies.care_session[0].value;
  pause();

  if (!step("task_feed", cookie, null, null, (d) => signedIn(d) && d.view.visits.some((v) => v.status === "open"))) return;
  pause();

  const visits = step("my_visits", cookie, null, null, signedIn);
  if (!visits) return;
  const due = visits.data.view.visits.find(
    (v) => v.status === "confirmed" && v.volunteer === visits.data.view.me.id && v.start + v.minutes * 60000 <= Date.now(),
  );
  if (!due) exec.test.abort(`${email} has no visit to report on. Run: node perf/seed.mjs`);
  pause();

  step("submit_report", cookie, "report",
    { id: due.id, impression: "Positive", duration: "as_planned", notes: "Performance test report." },
    (d) => d.view.visits.some((v) => v.id === due.id && v.status === "completed"));
  pause();
}

export function handleSummary({ metrics }) {
  const row = (...cells) => cells.map((c, i) => (i < 2 ? String(c).padEnd(15) : String(c).padStart(11))).join("");
  const lines = ["", row("users", "step", "requests", "avg ms", "p95 ms", "max ms", "errors", "result")];
  for (const { name, vus, iterations } of LEVELS)
    for (const s of STEPS) {
      const time = metrics[`http_req_duration{scenario:${name},name:${s}}`];
      const errors = metrics[`step_errors{scenario:${name},name:${s}}`];
      if (!time || !errors || !time.values.count) {
        lines.push(row(vus, s, "0", "-", "-", "-", "-", "NOT RUN"));
        continue;
      }
      const t = time.values;
      const passed = [time, errors].every((m) => Object.values(m.thresholds).every((x) => x.ok));
      const complete = t.count === vus * iterations;
      lines.push(row(vus, s, t.count, t.avg.toFixed(0), t["p(95)"].toFixed(0), t.max.toFixed(0),
        (errors.values.rate * 100).toFixed(1) + "%", !passed ? "FAIL" : complete ? "ok" : "INCOMPLETE"));
    }
  lines.push("", "Limits: p95 < 3000 ms and errors < 1% for every row.", "");
  return { stdout: lines.join("\n") };
}
