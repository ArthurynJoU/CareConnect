"use client";
import { useState } from "react";
import {
  Phone,
  Mail,
  ChevronDown,
  CheckCircle2,
  Download,
  Moon,
  Sun,
  KeyRound,
  Trash2,
} from "lucide-react";
import { roles, fullName, upcoming, isPostgresMember } from "@/lib/model";
import {
  Area,
  Back,
  Btn,
  Card,
  Detail,
  Field,
  Form,
  Link,
  Section,
  useCare,
  saveFile,
  Heading,
} from "./ui";
import { AccountFields, pickSkills } from "./auth";

export function Privacy() {
  return (
    <>
      <h1>Privacy notice</h1>
      <Card>
        <Detail title="Account information">
          CareConnect stores your name, email, role and contact details.
          Managers can review account details and visit requests.
        </Detail>
        <Detail title="Visit information">
          Open requests show the area, time, activity, skills and description.
          Keep names and exact addresses out of the description. Only the
          family, managers and the assigned volunteer can see the full profile
          and meeting point during a confirmed visit.
        </Detail>
        <Detail title="Reports and messages">
          Families and managers can read visit reports. Managers can read
          messages sent through the contact form.
        </Detail>
        <Detail title="Account controls">
          Open Account to change your details, download your records or delete
          your account. Deleting a family account also removes its profiles and
          visits. Reports from deleted volunteer accounts remain without the
          account name.
        </Detail>
        <Detail title="Preferences">
          Your browser saves the sidebar position and colour theme. A cookie
          keeps you signed in for up to seven days.
        </Detail>
      </Card>
    </>
  );
}
export function About() {
  return (
    <>
      <h1>About CareConnect</h1>
      <Card>
        <p>
          CareConnect helps families arrange volunteer visits for people with
          dementia.
        </p>
        <Detail title="Families">
          Request a visit, check the schedule and read reports.
        </Detail>
        <Detail title="Volunteers">
          Choose a visit nearby and share a short report afterwards.
        </Detail>
        <Detail title="Managers">
          Review accounts and requests, suggest visits and find replacements.
        </Detail>
      </Card>
      <Link to="register" kind="btn">
        Create an account
      </Link>
    </>
  );
}
function Numbers({ items }: { items: string[][] }) {
  return (
    <Card className="lines">
      {items.map(([name, phone]) => (
        <a
          className="line"
          href={"tel:" + phone.replace(/[^\d+]/g, "")}
          key={name + phone}
        >
          <strong>{name}</strong>
          <span className="link">
            <Phone size={18} />
            {phone}
          </span>
        </a>
      ))}
    </Card>
  );
}
export function Emergency() {
  const {
    view: { people, visits, office },
  } = useCare();
  const contacts = people
    .filter((p) =>
      visits.some(
        (v) => v.recipient === p.id && upcoming(v) && v.status === "confirmed",
      ),
    )
    .map((p) => [p.contact, p.phone]);
  if (office.phone) contacts.push(["CareConnect", office.phone]);
  return (
    <div className="stack narrow">
      <h1>Emergency contact</h1>
      <Section title="Emergency numbers in Austria">
        <Numbers
          items={[
            ["Ambulance", "144"],
            ["Police", "133"],
            ["Fire brigade", "122"],
            ["European emergency number", "112"],
          ]}
        />
      </Section>
      {!!contacts.length && (
        <Section title="Visit contacts">
          <Numbers
            items={contacts.filter(
              ([n, t], i) =>
                contacts.findIndex(([a, b]) => a === n && b === t) === i,
            )}
          />
        </Section>
      )}
      <Section title="Non-emergency numbers">
        <Numbers
          items={[
            ["Doctor on call", "141"],
            ["Health advice", "1450"],
          ]}
        />
      </Section>
      <a
        className="link fine"
        href="https://www.oesterreich.gv.at/en/themen/notfaelle_unfaelle_und_kriminalitaet/notrufnummern"
        target="_blank"
        rel="noreferrer"
      >
        Austrian government directory
      </a>
    </div>
  );
}
export function OfficeDetails() {
  const {
    view: { office: o },
  } = useCare();
  if (!Object.values(o).some(Boolean)) return null;
  return (
    <Card>
      <Detail title="Address">{o.address}</Detail>
      <Detail title="Office hours">{o.hours}</Detail>
      {o.phone && (
        <a href={"tel:" + o.phone.replace(/[^\d+]/g, "")} className="link">
          <Phone />
          {o.phone}
        </a>
      )}
      {o.email && (
        <a href={"mailto:" + o.email} className="link">
          <Mail />
          {o.email}
        </a>
      )}
    </Card>
  );
}
export function Contact() {
  const { run } = useCare(),
    [sent, setSent] = useState(false);
  return (
    <>
      <h1>Contact</h1>
      <OfficeDetails />
      {sent ? (
        <Card>
          <h2>
            <CheckCircle2 /> Message sent
          </h2>
          <Btn kind="secondary" onClick={() => setSent(false)}>
            Send another message
          </Btn>
        </Card>
      ) : (
        <Card>
          <h2>Message the managers</h2>
          <Form
            submit={async (b) => {
              if (await run("contact", b)) setSent(true);
            }}
          >
            <Field label="Full name" name="name" autoComplete="name" />
            <Field
              label="Email address"
              type="email"
              name="email"
              autoComplete="email"
            />
            <Area label="Message" name="body" required />
            <Btn type="submit">Send message</Btn>
          </Form>
        </Card>
      )}
      <p>
        For emergencies, use <Link to="emergency">Emergency contact</Link>.
      </p>
    </>
  );
}

export function Account() {
  const { view, me, run, go, notify, toggleTheme, dark } = useCare();
  const [mode, setMode] = useState("");
  const toggle = (s: string) => setMode(mode === s ? "" : s);
  function download() {
    const profiles = view.people.filter((p) => p.owner === me.id);
    const visits = view.visits.filter(
      (v) =>
        v.volunteer === me.id || profiles.some((p) => p.id === v.recipient),
    );
    saveFile(
      "CareConnect.json",
      JSON.stringify({ account: me, profiles, visits }, null, 2),
    );
  }
  return (
    <div className="stack narrow">
      <Heading
        action={
          <Btn kind="secondary" onClick={toggleTheme}>
            {dark ? <Sun /> : <Moon />}
            {dark ? "Light mode" : "Dark mode"}
          </Btn>
        }
      >
        Account
      </Heading>
      <Card>
        <h2>{roles[me.role]}</h2>
        <Form
          submit={async (b) => {
            if (await run("settings", { ...b, skills: pickSkills(b) }))
              notify("Details saved.");
          }}
        >
          <AccountFields role={me.role} values={me} />
          <div>
            <Btn type="submit">Save changes</Btn>
          </div>
        </Form>
      </Card>
      <Section
        title={
          isPostgresMember(me) ? "Password" : "Password and recovery"
        }
      >
        <Card>
          <div className="actions">
            <Btn kind="secondary" onClick={() => toggle("password")}>
              <KeyRound />
              Change password
            </Btn>
            {/* Recovery codes are not stored in PostgreSQL, so volunteers there do not get one. */}
            {!isPostgresMember(me) && (
              <Btn kind="secondary" onClick={() => toggle("newCode")}>
                New recovery code
              </Btn>
            )}
          </div>
          {(mode === "password" || mode === "newCode") && (
            <Form
              key={mode}
              submit={async (b) => {
                if (await run(mode, b)) {
                  setMode("");
                  if (mode === "newCode") go("recovery");
                  else notify("Password changed.");
                }
              }}
            >
              <Field
                label="Current password"
                name="current"
                type="password"
                autoComplete="current-password"
              />
              {mode === "password" ? (
                <Field
                  label="New password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  hint="At least 8 characters"
                />
              ) : (
                <p>Your old recovery code will stop working.</p>
              )}
              <div className="actions">
                <Btn type="submit">
                  {mode === "password" ? "Save password" : "Replace code"}
                </Btn>
                <Btn kind="plain" onClick={() => setMode("")}>
                  Cancel
                </Btn>
              </div>
            </Form>
          )}
        </Card>
      </Section>
      <Section title="Your data">
        <Card>
          <Link to="privacy">Privacy notice</Link>
          <div className="actions">
            <Btn kind="secondary" onClick={download}>
              <Download />
              Download my data
            </Btn>
            <Btn kind="dangerOutline" onClick={() => toggle("delete")}>
              <Trash2 />
              Delete account
            </Btn>
          </div>
          {mode === "delete" && (
            <Form
              submit={async (b) => {
                if (await run("delete", b)) {
                  go("login");
                  notify("Account deleted.");
                }
              }}
            >
              <h3>Delete {fullName(me)}’s account?</h3>
              <p>
                {me.role === "family"
                  ? "Your profiles, visits and reports will be deleted. "
                  : me.role === "volunteer"
                    ? "Your upcoming visits will need a replacement. Reports will stay without your name. "
                    : ""}
                This cannot be undone.
              </p>
              <Field
                label="Password"
                type="password"
                name="password"
                autoComplete="current-password"
              />
              <div className="actions">
                <Btn kind="danger" type="submit">
                  Delete my account
                </Btn>
                <Btn kind="secondary" onClick={() => setMode("")}>
                  Keep account
                </Btn>
              </div>
            </Form>
          )}
        </Card>
      </Section>
    </div>
  );
}
export function Guides() {
  const { view, me, run, go, notify, route, keyId } = useCare();
  const edit = me.role === "manager" && me.status === "approved";
  const guide = view.guides.find((g) => g.id === keyId);
  const [deleting, setDeleting] = useState(false);
  if (edit && route === "guide")
    return (
      <div className="stack narrow">
        <Back to="guides">Guidelines</Back>
        <h1>{guide ? "Edit guideline" : "Add guideline"}</h1>
        <Card>
          <Form
            submit={async (b) => {
              if (await run("guide", { id: guide?.id, ...b })) {
                go("guides");
                notify("Guideline saved.");
              }
            }}
          >
            <Field label="Title" name="title" defaultValue={guide?.title} />
            <Area
              label="Text"
              required
              name="body"
              defaultValue={guide?.body}
              rows={6}
            />
            <div className="actions">
              <Btn type="submit">Save guideline</Btn>
              <Link to="guides" kind="btn secondary">
                Cancel
              </Link>
            </div>
            {guide &&
              (deleting ? (
                <div className="actions">
                  <Btn
                    kind="danger"
                    onClick={async () => {
                      if (await run("deleteGuide", { id: keyId })) go("guides");
                    }}
                  >
                    Confirm deletion
                  </Btn>
                  <Btn kind="plain" onClick={() => setDeleting(false)}>
                    Keep guideline
                  </Btn>
                </div>
              ) : (
                <Btn kind="plain red" onClick={() => setDeleting(true)}>
                  Delete guideline
                </Btn>
              ))}
          </Form>
        </Card>
      </div>
    );
  return (
    <>
      <Heading
        action={
          edit && (
            <Link to="guide" kind="btn">
              Add guideline
            </Link>
          )
        }
      >
        Guidelines
      </Heading>
      <div className="stack small">
        {view.guides.map((g, i) => (
          <details key={g.id} open={i === 0}>
            <summary>
              {g.title}
              <ChevronDown />
            </summary>
            <p className="multiline">{g.body}</p>
            {edit && <Link to={"guide/" + g.id}>Edit guideline</Link>}
          </details>
        ))}
        {!view.guides.length && <p>No guidelines yet.</p>}
      </div>
    </>
  );
}
