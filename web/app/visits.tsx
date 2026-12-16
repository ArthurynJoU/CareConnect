"use client";
import { useState } from "react";
import {
  addDays,
  addWeeks,
  endOfMonth,
  format,
  isSameDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import {
  CalendarCheck,
  CalendarDays,
  CircleX,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  MapPin,
  Phone,
  Search,
  Star,
  LockKeyhole,
  MessageSquare,
} from "lucide-react";
import {
  ageFrom,
  durationResults,
  fullName,
  impressions,
  isDue,
  isOpen,
  profileFields,
  duration,
  upcoming,
  type Visit,
} from "@/lib/model";
import {
  Area,
  Back,
  Btn,
  Card,
  Detail,
  Empty,
  Field,
  Form,
  Link,
  Section,
  Select,
  Status,
  useCare,
  Heading,
  Missing,
} from "./ui";

export const when = (v: Visit) =>
  format(v.start, "EEE d MMM, HH:mm") +
  " – " +
  format(v.start + v.minutes * 60000, "HH:mm");
export function Visits({
  items,
  empty = "No visits yet.",
  badgeBelow = true,
}: {
  items: Visit[];
  empty?: string;
  /** The status badge under the title (default: with 24 px text it does not fit on the right). */
  badgeBelow?: boolean;
}) {
  const { view } = useCare();
  if (!items.length) return <Empty>{empty}</Empty>;
  return (
    <div className="stack tight">
      {items.map((v) => {
        const p = view.people.find((p) => p.id === v.recipient);
        return (
          <Link key={v.id} to={"visit/" + v.id} kind="visitRow">
            <span className="stamp">
              <span>{format(v.start, "MMM")}</span>
              <strong>{format(v.start, "d")}</strong>
            </span>
            <span className="grow">
              <strong>{v.title}</strong>
              <span className="muted fine">
                {format(v.start, "HH:mm")} · {duration(v.minutes)}
                {p ? " · " + fullName(p) : ""}
              </span>
              {badgeBelow && <Status v={v} />}
            </span>
            {!badgeBelow && <Status v={v} />}
            <ChevronRight />
          </Link>
        );
      })}
    </div>
  );
}
function TaskActions({ v }: { v: Visit }) {
  const { me, run, go, notify } = useCare();
  const offer = v.offers.includes(me.id);
  // Volunteers in PostgreSQL may accept one visit per day; the server checks it.
  if (me.status !== "approved")
    return <p className="muted">Account approval required to accept visits.</p>;
  return (
    <div className="actions">
      <Btn
        onClick={async () => {
          if (await run("accept", { id: v.id })) {
            go("visit/" + v.id);
            notify("Visit accepted.");
          }
        }}
      >
        Accept visit
      </Btn>
      {offer && (
        <Link kind="btn secondary" to={"decline/" + v.id}>
          Decline
        </Link>
      )}
    </div>
  );
}
export function Task({ v }: { v: Visit }) {
  const { me } = useCare();
  return (
    <Card className="task">
      <h3>{v.title}</h3>
      <p className="iconText">
        <CalendarDays />
        {when(v)} · {duration(v.minutes)}
      </p>
      <p className="iconText">
        <MapPin />
        {v.area}
      </p>
      {v.skills && (
        <p className="iconText">
          <Star />
          {v.skills}
        </p>
      )}
      {v.note && (
        <p className="iconText">
          <MessageSquare />
          Note from the manager: {v.note}
        </p>
      )}
      <div className="spread">
        <Link to={"visit/" + v.id}>
          View task
          <ChevronRight />
        </Link>
        {v.offers.includes(me.id) && <TaskActions v={v} />}
      </div>
    </Card>
  );
}
export function Feed() {
  const { me, view } = useCare(),
    [q, setQ] = useState(""),
    [date, setDate] = useState(""),
    [city, setCity] = useState(me?.city ?? ""),
    [skill, setSkill] = useState("");
  if (me.role !== "volunteer") return <Missing />;
  const filtered = !!(q || date || city || skill);
  const tasks = view.visits.filter(
    (v) =>
      isOpen(v) &&
      upcoming(v) &&
      (!date || format(v.start, "yyyy-MM-dd") === date) &&
      (!city || v.area === city) &&
      (!skill || v.skills.split(", ").includes(skill)) &&
      [v.area, v.title, v.skills, v.description]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  return (
    <>
      <h1>Community task feed</h1>
      <div className="filters wide">
        <Field
          label="Search"
          type="search"
          icon={Search}
          placeholder="Activity, area or skill"
          required={false}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Field
          label="Date"
          type="date"
          required={false}
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <Select
          label="City"
          required={false}
          value={city}
          onChange={(e) => setCity(e.target.value)}
        >
          <option value="">All cities</option>
          {view.options.cities.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
        <Select
          label="Skill"
          required={false}
          value={skill}
          onChange={(e) => setSkill(e.target.value)}
        >
          <option value="">All skills</option>
          {view.options.skills.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
        {filtered && (
          <Btn
            kind="secondary"
            onClick={() => {
              setDate("");
              setQ("");
              setCity("");
              setSkill("");
            }}
          >
            Clear
          </Btn>
        )}
      </div>
      <Section title={"Open requests (" + tasks.length + ")"}>
        {tasks.length ? (
          tasks.map((v) => <Task v={v} key={v.id} />)
        ) : (
          <Empty icon={ClipboardList}>
            {filtered ? "No matching visits." : "No open requests."}
          </Empty>
        )}
      </Section>
    </>
  );
}
const showOptions = {
  week: "This week",
  next: "Next week",
  month: "This month",
} as const;
type Show = keyof typeof showOptions;

/**
 * My visits / Visit schedule (Figma "05 My Visits"): arrows on both sides of the week, a "Show"
 * choice for the list, the 7 days (border and "1 visit", red "Cancelled"), "Needs a report"
 * and the list with the status badge under each title.
 */
export function Schedule() {
  const { view, me } = useCare();
  const [offset, setOffset] = useState(0),
    [show, setShow] = useState<Show>("week"),
    [day, setDay] = useState<number | null>(null);
  const from = addWeeks(startOfWeek(new Date(), { weekStartsOn: 1 }), offset),
    to = addDays(from, 7);
  const own = view.visits.filter(
    (v) =>
      me.role !== "volunteer" || !isOpen(v) || v.previous.includes(me.id),
  );
  // The list counts from the shown week: that week, the week after it, or its month.
  const [listFrom, listTo] =
    show === "next"
      ? [addDays(from, 7), addDays(from, 14)]
      : show === "month"
        ? [startOfMonth(from), addDays(endOfMonth(from), 1)]
        : [from, to];
  const due = own.filter((v) => isDue(v));
  // A visit under "Needs a report" (volunteers) is not listed again below.
  const inList = own.filter(
    (v) =>
      v.start >= listFrom.getTime() &&
      v.start < listTo.getTime() &&
      !(me.role === "volunteer" && isDue(v)),
  );
  function jump(n: number) {
    setOffset(n);
    setDay(null);
  }
  const listTitle =
    day !== null
      ? format(addDays(from, day), "EEEE d MMMM")
      : show === "month"
        ? format(from, "MMMM yyyy")
        : offset === 0
          ? showOptions[show]
          : format(listFrom, "d MMM") + " – " + format(addDays(listTo, -1), "d MMM");
  return (
    <>
      <Heading
        action={
          me.role === "family" && (
            <Link to="request" kind="btn">
              Request a visit
            </Link>
          )
        }
      >
        {me.role === "volunteer" ? "My visits" : "Visit schedule"}
      </Heading>
      <Card>
        <div className="spread wrap">
          <div className="row">
            <button
              className="square"
              onClick={() => jump(offset - 1)}
              aria-label="Previous week"
            >
              <ChevronLeft />
            </button>
            <h2 aria-live="polite">
              {format(from, "d MMM")} – {format(addDays(from, 6), "d MMM yyyy")}
            </h2>
            <button
              className="square"
              onClick={() => jump(offset + 1)}
              aria-label="Next week"
            >
              <ChevronRight />
            </button>
          </div>
          <Select
            label="Show"
            value={show}
            onChange={(e) => {
              setShow(e.target.value as Show);
              setDay(null);
            }}
          >
            {Object.entries(showOptions).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div className="week">
          {Array.from({ length: 7 }, (_, i) => {
            const date = addDays(from, i),
              that = own.filter((v) => isSameDay(v.start, date)),
              active = that.filter((v) => v.status !== "cancelled").length;
            const tone = active ? "hasVisit" : that.length ? "cancelledDay" : "";
            return (
              <button
                key={i}
                aria-pressed={i === day}
                className={
                  [isSameDay(date, Date.now()) ? "today" : "", tone].join(" ").trim()
                }
                onClick={() => setDay(day === i ? null : i)}
              >
                <span>{format(date, "EEE")}</span>
                {/* Phone: only the first letter (M T W ...) */}
                <span className="dayShort" aria-hidden>
                  {format(date, "EEEEE")}
                </span>
                <strong>{format(date, "d")}</strong>
                <span className="fine dayNote">
                  {/* Status = colour + icon + text (on the phone the legend gives the text) */}
                  {active ? (
                    <>
                      <CalendarCheck size={18} aria-hidden />
                      <em className="noteText">
                        {active === 1 ? "1 visit" : active + " visits"}
                      </em>
                    </>
                  ) : that.length ? (
                    <>
                      <CircleX size={18} aria-hidden />
                      <em className="noteText">Cancelled</em>
                    </>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
        {/* Phone only: what the markers in the day cells mean */}
        <p className="weekLegend muted" aria-hidden>
          <CalendarCheck size={18} /> visit
          <CircleX size={18} /> cancelled
        </p>
      </Card>
      {me.role === "volunteer" && (
        <Section title="Needs a report">
          <Visits items={due} empty="All your reports are sent." badgeBelow />
        </Section>
      )}
      <Section
        title={listTitle}
        action={
          day !== null && (
            <Btn kind="plain" onClick={() => setDay(null)}>
              {"Show " + showOptions[show].toLowerCase()}
            </Btn>
          )
        }
      >
        <Visits
          items={
            day === null
              ? inList
              : own.filter((v) => isSameDay(v.start, addDays(from, day)))
          }
          empty={day === null ? "No visits in this time." : "No visits on this day."}
          badgeBelow
        />
      </Section>
    </>
  );
}
export function Reports() {
  const { view } = useCare();
  return (
    <>
      <h1>Visit reports</h1>
      <Visits
        items={view.visits.filter((v) => v.report).reverse()}
        empty="No reports yet."
      />
    </>
  );
}
function ReportForm({ v }: { v: Visit }) {
  const { run, go, notify } = useCare();
  return (
    <div className="stack narrow">
      <Back to={"visit/" + v.id}>Visit details</Back>
      <h1>Visit report</h1>
      <Card>
        <h2>{v.title}</h2>
        <p>{when(v)}</p>
        <Form
          submit={async (b) => {
            if (
              await run("report", { ...b, id: v.id })
            ) {
              go("visit/" + v.id);
              notify("Report submitted.");
            }
          }}
        >
          <fieldset className="stack tight">
            <legend>How did the visit go?</legend>
            {impressions.map((x) => (
              <label key={x} className="option">
                <strong className="grow">{x}</strong>
                <input type="radio" name="impression" value={x} required />
              </label>
            ))}
          </fieldset>
          <fieldset className="stack tight">
            <legend>How long was the visit?</legend>
            {Object.entries(durationResults).map(([id, label]) => (
              <label key={id} className="option">
                <strong className="grow">{label}</strong>
                <input type="radio" name="duration" value={id} required />
              </label>
            ))}
          </fieldset>
          <Area label="Notes for the family" name="notes" rows={5} />
          <Btn type="submit">Submit report</Btn>
        </Form>
      </Card>
    </div>
  );
}
/**
 * A family member changes the time of a visit (step 2 of 3: visit -> new time -> saved).
 * If a volunteer had accepted, they lose the visit and can accept it again.
 */
function Reschedule({ v }: { v: Visit }) {
  const { run, go, notify } = useCare();
  return (
    <div className="stack narrow">
      <h1>Change the time</h1>
      <Card>
        <h2>{v.title}</h2>
        <Detail title="Current time">{when(v)}</Detail>
        <Form
          submit={async (b) => {
            const start = new Date(b.date + "T" + b.time).getTime();
            if (!(start > Date.now()))
              return notify("Choose a date and time in the future.", true);
            if (
              await run("reschedule", {
                id: v.id,
                start,
                minutes: Number(b.minutes),
              })
            ) {
              go("visit/" + v.id);
              notify("Visit changed.");
            }
          }}
        >
          <div className="pair">
            <Field
              type="date"
              name="date"
              label="Date"
              min={format(Date.now(), "yyyy-MM-dd")}
              defaultValue={format(v.start, "yyyy-MM-dd")}
            />
            <Field
              type="time"
              name="time"
              label="Start time"
              defaultValue={format(v.start, "HH:mm")}
            />
          </div>
          <Field
            label="Duration in minutes"
            type="number"
            name="minutes"
            min={1}
            max={1440}
            defaultValue={v.minutes}
          />
          {v.status === "confirmed" && (
            <p className="muted">
              The volunteer will lose this visit and can accept it again.
            </p>
          )}
          <div className="actions">
            <Link kind="btn secondary" to={"visit/" + v.id}>
              Keep current time
            </Link>
            <Btn type="submit">Save new time</Btn>
          </div>
        </Form>
      </Card>
    </div>
  );
}
/** After a family member cancelled a visit: where to go next. */
function Cancelled({ v }: { v: Visit }) {
  return (
    <div className="stack narrow">
      <h1>Visit cancelled</h1>
      <Card>
        <h2>{v.title}</h2>
        <p>{when(v)}</p>
        <div className="actions">
          <Link kind="btn secondary" to="dashboard">
            Go to dashboard
          </Link>
          <Link kind="btn" to="request">
            New request
          </Link>
        </div>
      </Card>
    </div>
  );
}
function Cancel({ v }: { v: Visit }) {
  const { run, go } = useCare();
  return (
    <div className="stack narrow">
      <h1>Cancel this visit?</h1>
      <Card>
        <h2>{v.title}</h2>
        <p>{when(v)}</p>
        <Form
          submit={async (b) => {
            if (await run("cancel", { ...b, id: v.id })) go("cancelled/" + v.id);
          }}
        >
          <div className="actions">
            <Link kind="btn secondary" to={"visit/" + v.id}>
              Keep visit
            </Link>
            <Btn kind="danger" type="submit">
              Cancel visit
            </Btn>
          </div>
        </Form>
      </Card>
    </div>
  );
}
/**
 * One screen for a volunteer to decline, with a required reason (saved in visit_declines):
 * - a suggested visit: it stays open for other volunteers;
 * - a visit they already took: it becomes open again for everyone.
 */
function Decline({ v }: { v: Visit }) {
  const { run, me, go, notify } = useCare();
  const taken = v.volunteer === me.id;
  return (
    <div className="stack narrow">
      <Back to={"visit/" + v.id}>Visit details</Back>
      <h1>{taken ? "Cancel this visit?" : "Decline this visit?"}</h1>
      <Card>
        <h2>{v.title}</h2>
        <p>{when(v)}</p>
        <p className="muted">
          {taken
            ? "The visit will be open again, so another volunteer can take it."
            : "The visit stays open for other volunteers."}
        </p>
        <Form
          submit={async (b) => {
            if (await run(taken ? "cancel" : "decline", { ...b, id: v.id })) {
              go("dashboard");
              notify(taken ? "Visit cancelled." : "Visit declined.");
            }
          }}
        >
          <Area name="reason" label="Reason for the manager" required />
          <div className="actions">
            <Link kind="btn secondary" to={"visit/" + v.id}>
              {taken ? "Keep visit" : "Back"}
            </Link>
            <Btn kind="danger" type="submit">
              {taken ? "Cancel visit" : "Decline visit"}
            </Btn>
          </div>
        </Form>
      </Card>
    </div>
  );
}
export function Review({ v }: { v: Visit }) {
  const { run, go, notify } = useCare();
  return (
    <div className="actions">
      <Btn
        disabled={v.start <= Date.now()}
        onClick={async () => {
          if (await run("review", { id: v.id, status: "approved" })) {
            go("coordination");
            notify("Request approved.");
          }
        }}
      >
        Approve
      </Btn>
      <Link kind="btn dangerOutline" to={"reject/" + v.id}>
        Decline
      </Link>
    </div>
  );
}
/** A manager declines a request: the reason is required and shown to the family (decline_reason). */
function DeclineRequest({ v }: { v: Visit }) {
  const { run, go, notify } = useCare();
  return (
    <div className="stack narrow">
      <Back to={"visit/" + v.id}>Visit details</Back>
      <h1>Decline this request?</h1>
      <Card>
        <h2>{v.title}</h2>
        <p>{when(v)}</p>
        <Form
          submit={async (b) => {
            if (
              await run("review", {
                id: v.id,
                status: "declined",
                reason: b.reason,
              })
            ) {
              go("coordination");
              notify("Request declined.");
            }
          }}
        >
          <Area
            name="reason"
            label="Reason for the family"
            placeholder="For example: Volunteers may not give medication."
            required
          />
          <div className="actions">
            <Link kind="btn secondary" to={"visit/" + v.id}>
              Back
            </Link>
            <Btn kind="danger" type="submit">
              Decline request
            </Btn>
          </div>
        </Form>
      </Card>
    </div>
  );
}
export function VisitDetails() {
  const { view, me, keyId, route } = useCare();
  const v = view.visits.find((v) => v.id === keyId);
  if (!v) return <Missing />;
  const family = me.role === "family",
    manager = me.role === "manager",
    volunteer = me.role === "volunteer";
  const p = view.people.find((p) => p.id === v.recipient),
    assigned = view.members.find((m) => m.id === v.volunteer),
    report = v.report;
  const canCancel =
    !manager && upcoming(v) && (family || v.volunteer === me.id);
  if (route === "report" && isDue(v) && volunteer) return <ReportForm v={v} />;
  if (route === "cancelled" && family && v.status === "cancelled")
    return <Cancelled v={v} />;
  if (route === "cancel" && canCancel)
    return volunteer ? <Decline v={v} /> : <Cancel v={v} />;
  if (route === "reschedule" && canCancel && family) return <Reschedule v={v} />;
  if (route === "reject" && manager && v.status === "pending")
    return <DeclineRequest v={v} />;
  if (route === "decline" && volunteer && v.offers.includes(me.id))
    return <Decline v={v} />;
  const back = manager
    ? "coordination"
    : volunteer && isOpen(v)
      ? "feed"
      : family && report
        ? "reports"
        : "schedule";
  return (
    <>
      <Back to={back}>
        {
          {
            coordination: "Coordination",
            feed: "Community task feed",
            reports: "Visit reports",
            schedule: volunteer ? "My visits" : "Visit schedule",
          }[back]
        }
      </Back>
      <Heading action={<Status v={v} />}>{v.title}</Heading>
      {report && (
        <Card>
          <h2>Visit report</h2>
          <div className="details">
            <Detail title="Impression">{report.impression}</Detail>
            {report.duration ? (
              <Detail title="Duration">
                {durationResults[report.duration]}
              </Detail>
            ) : (
              <Detail title="Time spent">
                {report.minutes ? duration(report.minutes) : ""}
              </Detail>
            )}
            <Detail title="Notes for the family">{report.notes}</Detail>
          </div>
          {/* Decided: the family only reads the report (no feedback form). */}
        </Card>
      )}
      <Card>
        <h2>{volunteer && isOpen(v) ? "Task details" : "Visit details"}</h2>
        <div className="details">
          {p && (
            <Detail title="Name">
              {volunteer ? (
                fullName(p)
              ) : (
                <Link to={"person/" + p.id}>{fullName(p)}</Link>
              )}
            </Detail>
          )}
          {assigned && <Detail title="Volunteer">{fullName(assigned)}</Detail>}
          <Detail title="When">{when(v)}</Detail>
          <Detail title="Duration">{duration(v.minutes)}</Detail>
          <Detail title="Area">{v.area}</Detail>
          <Detail title="Meeting point">{v.address}</Detail>
          <Detail title="Description">{v.description}</Detail>
          <Detail title="Skills">{v.skills}</Detail>
          {(family || manager) && v.status === "declined" && (
            <Detail
              title={family ? "Reason from the manager" : "Reason for the family"}
            >
              {v.reason}
            </Detail>
          )}
          {volunteer && v.note && (
            <Detail title="Note from the manager">{v.note}</Detail>
          )}
        </div>
        {manager && v.status === "pending" && <Review v={v} />}
        {manager && isOpen(v) && v.start > Date.now() && (
          <div>
            <Link kind="btn" to={"suggest/" + v.id}>
              {v.status === "rescheduled"
                ? "Find a volunteer again"
                : "Suggest to volunteers"}
            </Link>
          </div>
        )}
        {volunteer && isOpen(v) && (
          <>
            {v.status === "rescheduled" && v.previous.includes(me.id) && (
              <p className="muted">
                The time of this visit was changed, so it is no longer
                yours. You can accept it again if it still suits you.
              </p>
            )}
            <p className="iconText">
              <LockKeyhole />
              {v.address
                ? "The profile is available after acceptance."
                : "The profile and meeting point are available after acceptance."}
            </p>
            <TaskActions v={v} />
          </>
        )}
        {volunteer && v.status === "confirmed" && (
          <div className="actions">
            {isDue(v) ? (
              <Link kind="btn" to={"report/" + v.id}>
                Submit visit report
              </Link>
            ) : (
              <p className="muted">You can submit a report after the visit.</p>
            )}
            <Link to="guides">Guidelines</Link>
          </div>
        )}
      </Card>
      {p && volunteer && (
        <Card>
          <h2>Profile</h2>
          <div className="details">
            <Detail title="Age">{ageFrom(p.birthYear)}</Detail>
            {Object.entries(profileFields).map(([field, label]) => (
              <Detail key={field} title={label}>
                {p[field as keyof typeof profileFields]}
              </Detail>
            ))}
            <Detail title="Emergency contact">
              {p.contact}{" "}
              <a
                href={"tel:" + p.phone.replace(/[^\d+]/g, "")}
                className="link"
              >
                <Phone />
                {p.phone}
              </a>
            </Detail>
          </div>
        </Card>
      )}
      {canCancel && (
        <div className="actions">
          {family && (
            <Link to={"reschedule/" + v.id} kind="btn secondary">
              Change time
            </Link>
          )}
          <Link to={"cancel/" + v.id} kind="btn dangerOutline">
            Cancel visit
          </Link>
        </div>
      )}
    </>
  );
}
