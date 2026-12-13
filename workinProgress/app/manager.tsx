"use client";
import { useState } from "react";
import { Mail, Users } from "lucide-react";
import { format } from "date-fns";
import { fullName, roles, isOpen, upcoming } from "@/lib/model";
import {
  Back,
  Btn,
  Card,
  Detail,
  Empty,
  Field,
  Form,
  Link,
  Section,
  useCare,
  Heading,
  Missing,
  Status,
} from "./ui";
import { Visits, when } from "./visits";

export function Coordination() {
  const { me, view, run, notify } = useCare();
  if (me.role !== "manager" || me.status !== "approved") return <Missing />;
  const accounts = view.members.filter((a) => a.status === "pending");
  const pending = view.visits.filter((v) => v.status === "pending");
  const open = view.visits.filter((v) => isOpen(v) && upcoming(v));
  const scheduled = view.visits.filter(
    (v) => v.status === "confirmed" && upcoming(v),
  );
  async function review(id: string, status: string) {
    if (await run("approve", { id, status })) notify("Account " + status + ".");
  }
  return (
    <>
      <Heading
        action={
          <Link to="schedule" kind="btn secondary">
            Visit schedule
          </Link>
        }
      >
        Coordination
      </Heading>
      <Section title="Accounts to review">
        {accounts.length ? (
          accounts.map((a) => (
            <Card key={a.id}>
              <div className="spread">
                <h3>{fullName(a)}</h3>
                <span className="muted">{roles[a.role]}</span>
              </div>
              <div className="details">
                <Detail title="Email">{a.email}</Detail>
                <Detail title="Area">{a.area}</Detail>
                <Detail title="Skills and interests">{a.skills}</Detail>
              </div>
              <div className="actions">
                <Btn onClick={() => review(a.id, "approved")}>Approve</Btn>
                <Btn
                  kind="dangerOutline"
                  onClick={() => review(a.id, "declined")}
                >
                  Decline
                </Btn>
              </div>
            </Card>
          ))
        ) : (
          <Empty icon={Users}>No accounts awaiting review.</Empty>
        )}
      </Section>
      <Section title="Requests to review">
        <Visits items={pending} empty="No requests awaiting review." />
      </Section>
      <Section title="Open requests">
        <Visits items={open} empty="No open requests." />
      </Section>
      <Section title="Confirmed visits">
        <Visits items={scheduled} empty="No confirmed visits." />
      </Section>
    </>
  );
}
export function Suggest() {
  const { view, me, run, go, notify, keyId } = useCare();
  const v = view.visits.find((v) => v.id === keyId);
  const [picked, setPicked] = useState<string[]>([]);
  if (!v || me.role !== "manager" || !isOpen(v)) return <Missing />;
  const p = view.people.find((p) => p.id === v.recipient);
  const volunteers = view.members.filter(
    (m) =>
      m.role === "volunteer" &&
      m.status === "approved" &&
      !v.previous.includes(m.id),
  );
  const last = view.members.find(
    (m) => m.id === v.previous[v.previous.length - 1],
  );
  return (
    <>
      <Back to="coordination">Coordination</Back>
      <h1>
        {v.status === "replacement" ? "Find a replacement" : "Suggest a visit"}
      </h1>
      <Card>
        <div className="spread">
          <h2>{v.title}</h2>
          <Status v={v} />
        </div>
        <div className="details">
          {p && (
            <Detail title="Name">
              <Link to={"person/" + p.id}>{fullName(p)}</Link>
            </Detail>
          )}
          <Detail title="When">{when(v)}</Detail>
          <Detail title="Area">{v.area}</Detail>
          <Detail title="Skills">{v.skills}</Detail>
          <Detail title="Cancelled by">{fullName(last)}</Detail>
          <Detail title="Reason">{v.reason}</Detail>
          <Detail title="Handover notes">{v.handover}</Detail>
        </div>
      </Card>
      <Section title="Volunteers">
        {volunteers.length ? (
          <>
            {volunteers.map((m) => (
              <label className="option" key={m.id}>
                <div className="grow">
                  <strong>{fullName(m)}</strong>
                  <span className="muted">
                    {[m.area, m.skills].filter(Boolean).join(" · ")}
                  </span>
                </div>
                {v.offers.includes(m.id) ? (
                  <span>Sent</span>
                ) : (
                  <input
                    type="checkbox"
                    checked={picked.includes(m.id)}
                    onChange={(e) =>
                      setPicked(
                        e.target.checked
                          ? [...picked, m.id]
                          : picked.filter((x) => x !== m.id),
                      )
                    }
                  />
                )}
              </label>
            ))}
            <p className="muted">
              The first volunteer to accept gets the visit.
            </p>
            <div>
              <Btn
                disabled={!picked.length}
                onClick={async () => {
                  if (await run("suggest", { id: v.id, offers: picked })) {
                    go("coordination");
                    notify("Visit suggested.");
                  }
                }}
              >
                Send suggestion
              </Btn>
            </div>
          </>
        ) : (
          <Empty icon={Users}>No eligible volunteers.</Empty>
        )}
      </Section>
    </>
  );
}
export function Organisation() {
  const { me, view, route, run, notify } = useCare();
  const o = view.office;
  if (me.role !== "manager") return <Missing />;
  if (route === "messages")
    return (
      <>
        <h1>Messages</h1>
        {view.messages.length ? (
          view.messages.map((m) => (
            <Card key={m.id}>
              <div className="spread">
                <h3>{m.name}</h3>
                <span className="muted">
                  {format(m.time, "d MMM yyyy, HH:mm")}
                </span>
              </div>
              <p className="multiline">{m.body}</p>
              <div className="spread">
                <a className="link" href={"mailto:" + m.email}>
                  <Mail />
                  {m.email}
                </a>
                <Btn
                  kind="secondary slim"
                  onClick={() => run("read", { id: m.id })}
                >
                  {m.read ? "Mark unread" : "Mark as read"}
                </Btn>
              </div>
            </Card>
          ))
        ) : (
          <Empty icon={Mail}>No messages.</Empty>
        )}
      </>
    );
  return (
    <div className="stack narrow">
      <h1>Organisation</h1>
      <Card>
        <h2>Contact details</h2>
        <p className="muted">These details appear on the contact page.</p>
        <Form
          submit={async (b) => {
            if (await run("office", b)) notify("Contact details saved.");
          }}
        >
          <Field
            label="Address"
            defaultValue={o.address}
            name="address"
            required={false}
          />
          <Field
            label="Office hours"
            defaultValue={o.hours}
            name="hours"
            required={false}
          />
          <Field
            label="Phone"
            type="tel"
            defaultValue={o.phone}
            name="phone"
            required={false}
          />
          <Field
            label="Email address"
            type="email"
            defaultValue={o.email}
            name="email"
            required={false}
          />
          <div>
            <Btn type="submit">Save changes</Btn>
          </div>
        </Form>
      </Card>
    </div>
  );
}
