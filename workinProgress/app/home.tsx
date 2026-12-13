"use client";
import { useState } from "react";
import {
  Award,
  ChevronRight,
  Plus,
  Users,
  Search,
  Phone,
  UserRound,
  CalendarPlus,
} from "lucide-react";
import { format } from "date-fns";
import {
  fullName,
  initials,
  isDue,
  isOpen,
  isPostgresMember,
  upcoming,
  profileFields,
  activities,
  ageFrom,
  duration,
  preferredAges,
  preferredGenders,
  relationships,
  type Visit,
  type Recipient,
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
  useCare,
  Heading,
  Missing,
} from "./ui";
import { Visits, Task, when } from "./visits";
import { PersonFields, SkillChecks, pickSkills } from "./auth";

function Metrics({ items }: { items: [string, number | string][] }) {
  return (
    <div className="metrics">
      {items.map(([label, value]) => (
        <Card key={label}>
          <span className="muted">{label}</span>
          <strong>{value}</strong>
        </Card>
      ))}
    </div>
  );
}
function Badges({ done }: { done: Visit[] }) {
  const { me } = useCare();
  const anniversary = new Date(me.joined);
  anniversary.setFullYear(anniversary.getFullYear() + 1);
  const items: [string, boolean, string][] = [
    [
      "First visit",
      done.length > 0,
      done.length ? format(done[0].start, "d MMM yyyy") : "0 of 1 completed",
    ],
    [
      "10 visits",
      done.length >= 10,
      Math.min(done.length, 10) + " of 10 completed",
    ],
    [
      "One year",
      anniversary.getTime() <= Date.now(),
      "Joined " + format(me.joined, "MMM yyyy"),
    ],
  ];
  return (
    <Section title="My badges">
      <div className="metrics badges">
        {items.map(([title, earned, text]) => (
          <Card key={title} className={earned ? "earned" : ""}>
            <Award />
            <strong>{title}</strong>
            <span className="muted">{text}</span>
          </Card>
        ))}
      </div>
    </Section>
  );
}
export function Dashboard() {
  const { me, view } = useCare();
  const { visits, members, people } = view;
  const done = visits.filter((v) => v.report),
    due = visits.filter((v) => isDue(v)),
    next = visits.filter((v) => upcoming(v) && v.status === "confirmed");
  const offers = visits.filter((v) => v.offers.includes(me.id) && isOpen(v));
  const open = visits.filter((v) => isOpen(v) && upcoming(v));
  // Rescheduled: the time changed and the volunteer lost the slot, so it needs a volunteer again.
  const rescheduled = open.filter((v) => v.status === "rescheduled");
  const pending = visits.filter((v) => v.status === "pending");
  const tasks =
    members.filter((m) => m.status === "pending").length + pending.length;
  return (
    <>
      <Heading
        action={
          me.role === "family" ? (
            <Link to={people.length ? "request" : "edit"} kind="btn">
              <Plus />
              {people.length ? "Request a visit" : "Add a person"}
            </Link>
          ) : me.role === "manager" ? (
            <Link to="coordination" kind="btn">
              Coordination
            </Link>
          ) : (
            <Link to="feed" kind="btn">
              Browse open tasks
            </Link>
          )
        }
      >
        Dashboard
      </Heading>
      {me.role === "volunteer" ? (
        <>
          {me.status !== "approved" && (
            <div className="notice">
              {me.status === "declined"
                ? "Your application was declined."
                : "Your account is awaiting approval. You can browse tasks in the meantime."}{" "}
              <Link to="contact">Contact</Link>
            </div>
          )}
          <Metrics
            items={[
              ["Upcoming visits", next.length],
              ["Completed visits", done.length],
              [
                "Hours counted",
                // PostgreSQL volunteers: volunteer_stats.hours_counted
                me.hours ??
                  Number(
                    (
                      done.reduce(
                        (sum, v) => sum + (v.report!.minutes ?? v.minutes),
                        0,
                      ) / 60
                    ).toFixed(2),
                  ),
              ],
            ]}
          />
          {!!offers.length && (
            <Section title="Suggested visits">
              {offers.map((v) => (
                <Task v={v} key={v.id} />
              ))}
            </Section>
          )}
          {!!due.length && (
            <Section title="Reports due">
              <Visits items={due} />
            </Section>
          )}
          <Section
            title="Next visits"
            action={
              <Link to="schedule">
                My visits
                <ChevronRight />
              </Link>
            }
          >
            <Visits items={next.slice(0, 3)} empty="No upcoming visits." />
          </Section>
          <Badges done={done} />
        </>
      ) : me.role === "family" ? (
        <>
          <Section
            title="People"
            action={
              !!people.length && (
                <Link to="edit">
                  <Plus />
                  Add a person
                </Link>
              )
            }
          >
            <PersonList items={people} />
          </Section>
          <Section
            title="Upcoming visits"
            action={
              <Link to="schedule">
                Full schedule
                <ChevronRight />
              </Link>
            }
          >
            <Visits
              items={visits.filter(upcoming).slice(0, 4)}
              empty="No upcoming visits."
            />
          </Section>
          {!!done.length && (
            <Section
              title="Latest reports"
              action={
                <Link to="reports">
                  All reports
                  <ChevronRight />
                </Link>
              }
            >
              <Visits items={done.slice(-2).reverse()} />
            </Section>
          )}
        </>
      ) : (
        <>
          {rescheduled.map((v) => (
            <div key={v.id} className="notice alert">
              <strong>Needs a volunteer again</strong>
              <span>
                {fullName(people.find((p) => p.id === v.recipient))} · {when(v)}
              </span>
              <Link kind="btn" to={"suggest/" + v.id}>
                Find a volunteer
              </Link>
            </div>
          ))}
          <Metrics
            items={[
              ["Open requests", open.length],
              ["Upcoming visits", next.length],
              ["Pending reviews", tasks],
            ]}
          />
          <Section
            title="Open requests"
            action={
              <Link to="coordination">
                Review requests
                <ChevronRight />
              </Link>
            }
          >
            <Visits items={open.slice(0, 4)} empty="No open requests." />
          </Section>
          <Section
            title="Upcoming visits"
            action={
              <Link to="schedule">
                Full schedule
                <ChevronRight />
              </Link>
            }
          >
            <Visits items={next.slice(0, 3)} empty="No upcoming visits." />
          </Section>
        </>
      )}
    </>
  );
}
function PersonList({ items }: { items: Recipient[] }) {
  return !items.length ? (
    <Empty icon={Users}>No people to show.</Empty>
  ) : (
    <Card className="lines">
      {items.map((p) => (
        <Link key={p.id} kind="line" to={"person/" + p.id}>
          <span className="avatar">{initials(p)}</span>
          <span className="grow">
            <strong>{fullName(p)}</strong>
            <span className="muted">{p.area}</span>
          </span>
          <ChevronRight />
        </Link>
      ))}
    </Card>
  );
}
export function People() {
  const { me, view } = useCare(),
    [query, setQuery] = useState("");
  if (me.role === "volunteer") return <Missing />;
  const items = view.people.filter((p) =>
    (fullName(p) + " " + p.area)
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  );
  return (
    <>
      <Heading
        action={
          me.role === "family" && (
            <Link to="edit" kind="btn">
              <Plus />
              Add a person
            </Link>
          )
        }
      >
        {me.role === "family" ? "People" : "Recipient profiles"}
      </Heading>
      <Field
        type="search"
        label="Search by name or area"
        icon={Search}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        required={false}
      />
      <PersonList items={items} />
    </>
  );
}
export function Profile() {
  const { me, route, keyId, view, run, go, notify } = useCare();
  const p = view.people.find((p) => p.id === keyId),
    family = me.role === "family";
  if ((keyId && !p) || me.role === "volunteer") return <Missing />;
  const fields = Object.entries(profileFields) as [
    keyof typeof profileFields,
    string,
  ][];
  if (route === "edit" && family)
    return (
      <div className="stack narrow">
        <Back to={p ? "person/" + p.id : "people"}>
          {p ? "Profile" : "People"}
        </Back>
        <h1>{p ? "Edit profile" : "Add a person"}</h1>
        <Form
          submit={async (b) => {
            const r = await run("person", { ...b, id: p?.id });
            if (r) {
              go("person/" + r.target);
              notify("Profile saved.");
            }
          }}
        >
          <PersonFields
            values={p as Recipient & Record<string, string>}
            contact={{ name: fullName(me), phone: me.phone }}
          />
          <div className="actions">
            <Btn type="submit">Save profile</Btn>
            <Link to={p ? "person/" + p.id : "people"} kind="btn secondary">
              Cancel
            </Link>
          </div>
        </Form>
      </div>
    );
  if (!p) return <Missing />;
  const visits = view.visits.filter((v) => v.recipient === p.id);
  const current = new Set(
    visits.filter((v) => v.status === "confirmed").map((v) => v.volunteer),
  );
  const previous = new Set(
    visits.flatMap((v) => [...v.previous, ...(v.report ? [v.volunteer] : [])]),
  );
  const volunteers = view.members.filter(
    (m) => current.has(m.id) || previous.has(m.id),
  );
  return (
    <>
      <Back to="people">{family ? "People" : "Recipient profiles"}</Back>
      <Heading
        action={
          family && (
            <Link to={"edit/" + p.id} kind="btn secondary">
              Edit profile
            </Link>
          )
        }
      >
        {fullName(p)}
      </Heading>
      <Card>
        <h2>Profile</h2>
        <div className="details">
          <Detail title="Age">{ageFrom(p.birthYear)}</Detail>
          <Detail title={p.city ? "City" : "Area"}>{p.city || p.area}</Detail>
          {family && p.relationship && (
            <Detail title="You are his or her">
              {relationships[p.relationship]}
            </Detail>
          )}
          {fields.map(([name, label]) => (
            <Detail key={name} title={label}>
              {p[name]}
            </Detail>
          ))}
          <Detail title="Emergency contact">
            {p.contact}{" "}
            <a className="link" href={"tel:" + p.phone.replace(/[^\d+]/g, "")}>
              <Phone />
              {p.phone}
            </a>
          </Detail>
          {p.preferredGender && (
            <Detail title="Preferred volunteer">
              {p.preferredGender === "any" && p.preferredAge === "any"
                ? "No preference"
                : "Gender: " +
                  preferredGenders[p.preferredGender] +
                  " · Age: " +
                  preferredAges[p.preferredAge ?? "any"]}
            </Detail>
          )}
        </div>
      </Card>
      <Section title="Volunteers">
        {volunteers.length ? (
          <Card className="lines">
            {volunteers.map((m) => (
              <div className="line" key={m.id}>
                <span className="grow">{fullName(m)}</span>
                <span className="muted">
                  {current.has(m.id) ? "Current" : "Previous"}
                </span>
              </div>
            ))}
          </Card>
        ) : (
          <Empty icon={UserRound}>No volunteers assigned.</Empty>
        )}
      </Section>
      <Section
        title="Visits"
        action={
          family && (
            <Link to={"request/" + p.id}>
              <CalendarPlus />
              Request a visit
            </Link>
          )
        }
      >
        <Visits items={visits} />
      </Section>
    </>
  );
}

type Fields = Record<string, string>;
/** Statuses that hold the day for a person (one visit per day, F10). */
const holdsDay = ["pending", "open", "confirmed", "rescheduled", "replacement"];
const withoutSkills = (f: Fields) =>
  Object.fromEntries(Object.entries(f).filter(([k]) => !k.startsWith("skill:")));
export function Request() {
  const {
    view: { people, visits, options },
    me,
    keyId,
    go,
    run,
    notify,
  } = useCare();
  const [step, setStep] = useState(1),
    [data, setData] = useState<Fields>({
      recipient: keyId || people[0]?.id || "",
      activity: "",
    });
  const p = people.find((p) => p.id === data.recipient);
  if (me.role !== "family") return <Missing />;
  if (!p)
    return (
      <>
        <h1>Request a visit</h1>
        <Card>
          <p>Add a person before requesting a visit.</p>
          <Link to="edit" kind="btn">
            Add a person
          </Link>
        </Card>
      </>
    );
  const move = (step: number) => {
    setStep(step);
    window.scrollTo(0, 0);
  };
  const title = data.title;
  const city = p.city || p.area; // from the person's profile, not typed again
  const skills = pickSkills(data);
  const start = new Date(data.date + "T" + data.time).getTime();
  // Activities in two groups (activities.for_whom); without PostgreSQL his old list.
  const groups: [string, string[]][] = options.activities.length
    ? [
        ["Help for you", options.activities.filter((a) => a.forWhom === "relative")],
        ["Time with the person", options.activities.filter((a) => a.forWhom === "person")],
        ["Other", options.activities.filter((a) => a.forWhom === null)],
      ].map(([label, list]) => [
        label as string,
        (list as typeof options.activities).map((a) => a.name),
      ])
    : [["Activity", activities]];
  function details(b: Fields) {
    if (!(new Date(b.date + "T" + b.time).getTime() > Date.now()))
      return notify("Choose a date and time in the future.", true);
    // One visit per day per person (the server checks again on Submit)
    const same = visits.find(
      (v) =>
        v.recipient === p!.id &&
        holdsDay.includes(v.status) &&
        format(v.start, "yyyy-MM-dd") === b.date,
    );
    if (same)
      return notify(
        `${fullName(p)} already has a visit on this day (“${same.title}”). Only one visit per day is possible, please choose another date.`,
        true,
      );
    setData({ ...data, ...b });
    move(3);
  }
  async function publish() {
    if (start <= Date.now()) {
      move(2);
      notify("Choose a date and time in the future.", true);
      return;
    }
    const result = await run("publish", {
      recipient: p!.id,
      title,
      description: data.description,
      start,
      minutes: Number(data.minutes),
      activity: data.activity,
      area: city,
      address: data.address,
      // PostgreSQL: names for visit_request_skills; his D1 code expects one text
      skills: isPostgresMember(me) ? skills : skills.join(", "),
    });
    if (result) {
      go("visit/" + result.target);
      notify("Request sent for approval.");
    }
  }
  return (
    <div className="stack narrow">
      <h1>Request a visit</h1>
      <div className="stack tight">
        <p className="muted">
          Step {step} of 3 ·{" "}
          {["Activity", "Time and place", "Review"][step - 1]}
        </p>
        <div className="steps">
          {[1, 2, 3].map((n) => (
            <span className={n <= step ? "on" : ""} key={n} />
          ))}
        </div>
      </div>
      {step === 1 ? (
        <Form
          key={step}
          submit={(b) => {
            setData({ ...withoutSkills(data), ...b });
            move(2);
          }}
        >
          <Select
            label="Person receiving the visit"
            name="recipient"
            value={p.id}
            onChange={(e) =>
              setData({
                ...data,
                recipient: e.target.value,
                address: "",
              })
            }
          >
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {fullName(p)}
              </option>
            ))}
          </Select>
          {groups.map(([label, list]) => (
            <fieldset className="stack tight" key={label}>
              <legend>{label}</legend>
              {list.map((a) => (
                <label
                  key={a}
                  className={"option" + (data.activity === a ? " chosen" : "")}
                >
                  <strong className="grow">{a}</strong>
                  <input
                    type="radio"
                    name="activity"
                    required
                    checked={data.activity === a}
                    value={a}
                    onChange={() => setData({ ...data, activity: a })}
                  />
                </label>
              ))}
            </fieldset>
          ))}
          <Field
            name="title"
            label="Title"
            placeholder="For example: Coffee and a walk with Maria"
            defaultValue={data.title}
          />
          <Area
            name="description"
            label="Description (optional)"
            defaultValue={data.description}
          />
          <SkillChecks
            legend="Skills that would help (optional)"
            checked={(s) => data["skill:" + s] === "on"}
          />
          <p className="muted fine">
            Volunteers can see these details. Leave out names and addresses.
          </p>
          <div className="actions">
            <Btn type="submit">Continue</Btn>
            <Link kind="btn secondary" to="dashboard">
              Cancel
            </Link>
          </div>
        </Form>
      ) : step === 2 ? (
        <Form key={step} submit={details}>
          <Card>
            <div className="pair">
              <Field
                type="date"
                name="date"
                label="Date"
                min={format(Date.now(), "yyyy-MM-dd")}
                defaultValue={data.date}
              />
              <Field
                type="time"
                name="time"
                label="Start time"
                defaultValue={data.time}
              />
            </div>
            <Field
              label="Duration in minutes"
              type="number"
              name="minutes"
              min={1}
              max={1440}
              defaultValue={data.minutes || 60}
            />
            <Detail title="City">{city}</Detail>
            <Field
              label="Meeting point"
              name="address"
              placeholder="Street, number, postcode and city"
              hint="Full address. Approved volunteers can see it."
              defaultValue={data.address}
            />
          </Card>
          <div className="actions">
            <Btn
              kind="secondary"
              onClick={(e) => {
                setData({
                  ...data,
                  ...(Object.fromEntries(
                    new FormData(e.currentTarget.form!),
                  ) as Fields),
                });
                move(1);
              }}
            >
              Back
            </Btn>
            <Btn type="submit">Review request</Btn>
          </div>
        </Form>
      ) : (
        <>
          <Card>
            <h2>{title}</h2>
            <div className="details">
              <Detail title="Name">{fullName(p)}</Detail>
              <Detail title="When">
                {format(start, "EEE d MMM yyyy, HH:mm")} ·{" "}
                {duration(Number(data.minutes))}
              </Detail>
              <Detail title="Activity">{data.activity}</Detail>
              <Detail title="City">{city}</Detail>
              <Detail title="Meeting point">{data.address}</Detail>
              <Detail title="Description">{data.description}</Detail>
              <Detail title="Skills">{skills.join(", ")}</Detail>
            </div>
          </Card>
          <div className="actions">
            <Btn kind="secondary" onClick={() => move(2)}>
              Back
            </Btn>
            <Btn onClick={publish}>Submit request</Btn>
          </div>
        </>
      )}
    </div>
  );
}
