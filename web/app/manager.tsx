"use client";
import { useEffect, useState } from "react";
import {
  CheckCircle2, Sparkles, Users } from "lucide-react";
import {
  fullName,
  genders,
  roles,
  isOpen,
  upcoming,
  type Member,
  type Recommendation,
  type Recommendations,
  type Visit,
} from "@/lib/model";
import {
  Area,
  Back,
  Btn,
  Card,
  Detail,
  Empty,
  Form,
  Link,
  Section,
  useCare,
  Heading,
  Missing,
  Status,
} from "./ui";
import { Visits, when } from "./visits";
import { OfficeDetails } from "./general";

/** One account waiting for approval (volunteer or manager). */
function AccountCard({ a }: { a: Member }) {
  const { me, view, run, notify } = useCare();
  async function review(status: string, cities: string[] = []) {
    if (await run("approve", { id: a.id, status, cities }))
      notify("Account " + status + ".");
  }
  const manager = a.role === "manager";
  return (
    <Card>
      <div className="spread">
        <h3>{fullName(a)}</h3>
        <span className="muted">{roles[a.role]}</span>
      </div>
      <div className="details">
        <Detail title="Email">{a.email}</Detail>
        <Detail title="Phone">{a.phone}</Detail>
        {!manager && (
          <>
            <Detail title="City">{a.city}</Detail>
            <Detail title="Gender">{a.gender && genders[a.gender]}</Detail>
            <Detail title="Birth year">{a.birthYear}</Detail>
            <Detail title="Skills">{a.skillList?.join(", ")}</Detail>
            <Detail title="Interests">{a.interests}</Detail>
            <Detail title="Why they want to help">{a.motivation}</Detail>
          </>
        )}
      </div>
      {manager ? (
        // Only managers with can_approve_managers see new managers. Approving assigns cities.
        <Form
          submit={(b) =>
            review(
              "approved",
              Object.keys(b)
                .filter((k) => k.startsWith("city:"))
                .map((k) => k.slice(5)),
            )
          }
        >
          <fieldset className="stack tight">
            <legend>Cities for this manager</legend>
            {view.options.cities.map((c) => (
              <label key={c} className="check">
                <input type="checkbox" name={"city:" + c} />
                <span>{c}</span>
              </label>
            ))}
          </fieldset>
          <div className="actions">
            {me.canApproveManagers && <Btn type="submit">Approve</Btn>}
            <Btn kind="dangerOutline" onClick={() => review("declined")}>
              Decline
            </Btn>
          </div>
        </Form>
      ) : (
        <div className="actions">
          <Btn onClick={() => review("approved")}>Approve</Btn>
          <Btn kind="dangerOutline" onClick={() => review("declined")}>
            Decline
          </Btn>
        </div>
      )}
    </Card>
  );
}

export function Coordination() {
  const { me, view } = useCare();
  if (me.role !== "manager" || me.status !== "approved") return <Missing />;
  const accounts = view.members.filter((a) => a.status === "pending");
  const pending = view.visits.filter((v) => v.status === "pending");
  // "Needs a volunteer" = open and rescheduled
  const open = view.visits.filter((v) => isOpen(v) && upcoming(v));
  const scheduled = view.visits.filter(
    (v) => v.status === "confirmed" && upcoming(v),
  );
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
      {!!me.cities?.length && (
        <p className="muted">Your cities: {me.cities.join(", ")}</p>
      )}
      <Section title="Accounts to review">
        {accounts.length ? (
          accounts.map((a) => <AccountCard a={a} key={a.id} />)
        ) : (
          <Empty icon={Users}>No accounts awaiting review.</Empty>
        )}
      </Section>
      <Section title="Requests to review">
        <Visits items={pending} empty="No requests awaiting review." />
      </Section>
      <Section title="Needs a volunteer">
        <Visits items={open} empty="No open requests." />
      </Section>
      <Section title="Confirmed visits">
        <Visits items={scheduled} empty="No confirmed visits." />
      </Section>
    </>
  );
}

/**
 * One short line in plain words about what matched, from the recommender's four factors
 * (each 0..1). For example: "Shared interests, has the wanted skill".
 */
export function matchLine(r: Recommendation, v: Visit, person: string) {
  const parts: string[] = [];
  if (r.familiarity) parts.push(`has visited ${person} before`);
  if (r.sharedInterests >= 0.34) parts.push("shared interests");
  if (r.fitForTask >= 0.34) parts.push("fits this visit");
  const wanted = v.skills ? v.skills.split(", ").length : 0;
  const has = Math.round(r.skillMatch * wanted);
  if (wanted && has === wanted)
    parts.push(wanted === 1 ? "has the wanted skill" : "has the wanted skills");
  else if (has) parts.push(`has ${has} of ${wanted} wanted skills`);
  if (!parts.length) return "Free on that day, few matches";
  const line = parts.join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

export function Suggest() {
  const { view, me, run, go, notify, keyId } = useCare();
  const v = view.visits.find((v) => v.id === keyId);
  const [picked, setPicked] = useState<string[]>([]);
  const [result, setResult] = useState<Recommendations | null>(null);
  const ready = !!v && me.role === "manager" && isOpen(v);
  // The app server asks the recommender (never the browser).
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    run("recommendations", { id: keyId }).then((r) => {
      if (alive) setResult(r?.recommendations ?? { status: "unavailable" });
    });
    return () => {
      alive = false;
    };
    // Load once per request; `run` is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyId, ready]);
  if (!v || !ready) return <Missing />;
  const p = view.people.find((p) => p.id === v.recipient);
  const previous = view.members.find((m) => m.id === v.previous[0]);
  const rescheduled = v.status === "rescheduled";
  return (
    <>
      <Back to="coordination">Coordination</Back>
      <h1>{rescheduled ? "Find a volunteer again" : "Suggest a visit"}</h1>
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
          {rescheduled && previous && (
            <Detail title="Previous volunteer">
              {fullName(previous)} (the time was changed)
            </Detail>
          )}
        </div>
      </Card>
      <Section title="Recommended volunteers">
        {!result ? (
          <p className="muted">Loading recommendations…</p>
        ) : result.status === "unavailable" ? (
          <Empty icon={Sparkles}>Recommendations are unavailable</Empty>
        ) : result.status === "message" ? (
          <Empty icon={Sparkles}>{result.message}</Empty>
        ) : !result.items.length ? (
          <Empty icon={Users}>No matching volunteers.</Empty>
        ) : (
          <Form
            submit={async (b) => {
              if (
                await run("suggest", { id: v.id, offers: picked, note: b.note })
              ) {
                go("coordination");
                notify("Visit suggested.");
              }
            }}
          >
            <p className="muted fine">
              {result.status === "fallback"
                ? "Recommendations are unavailable, showing all available volunteers."
                : "Best match first. The percentage combines visits with this person before, shared interests, fit for this visit and wanted skills."}
            </p>
            {result.items.map((r) => (
              <label className="option" key={r.volunteer}>
                <div className="grow stack tight">
                  <span className="spread">
                    <Link to={"volunteer/" + userKey(r.volunteer)}>
                      <strong>{r.name}</strong>
                    </Link>
                    {"score" in r && (
                      <strong>{Math.round(r.score * 100)}%</strong>
                    )}
                  </span>
                  {"score" in r && (
                    <span className="muted fine">
                      {matchLine(r, v, p ? p.first : "this person")}
                    </span>
                  )}
                </div>
                {v.offers.includes(r.volunteer) ? (
                  <span className="status confirmed">
                    <CheckCircle2 size={16} aria-hidden />
                    Sent
                  </span>
                ) : (
                  <input
                    type="checkbox"
                    checked={picked.includes(r.volunteer)}
                    onChange={(e) =>
                      setPicked(
                        e.target.checked
                          ? [...picked, r.volunteer]
                          : picked.filter((x) => x !== r.volunteer),
                      )
                    }
                  />
                )}
              </label>
            ))}
            <Area
              name="note"
              label="Note for the volunteer"
              placeholder="For example: You already know Maria, she would be happy to see you."
            />
            <p className="muted">
              The first volunteer to accept gets the visit.
            </p>
            <div>
              <Btn type="submit" disabled={!picked.length}>
                Send suggestion
              </Btn>
            </div>
          </Form>
        )}
      </Section>
    </>
  );
}

/** "pg:4" -> "4" for the URL volunteer/4. */
const userKey = (memberKey: string) => memberKey.replace(/^pg:/, "");

/** Read-only volunteer profile for managers (volunteers in their own cities). */
export function VolunteerProfile() {
  const { me, view, keyId } = useCare();
  const v = view.members.find(
    (m) => m.role === "volunteer" && m.id === "pg:" + keyId,
  );
  if (me.role !== "manager" || !v || !me.cities?.includes(v.city ?? ""))
    return <Missing />;
  return (
    <div className="stack narrow">
      <Back to="coordination">Coordination</Back>
      <h1>{fullName(v)}</h1>
      <Card>
        <div className="details">
          <Detail title="City">{v.city}</Detail>
          <Detail title="Skills">{v.skillList?.join(", ") || "None given"}</Detail>
          <Detail title="Interests">{v.interests || "None given"}</Detail>
          <Detail title="Why they want to help">
            {v.motivation || "None given"}
          </Detail>
          <Detail title="Completed visits">{String(v.completedVisits ?? 0)}</Detail>
        </div>
      </Card>
    </div>
  );
}

/** Decided: static text, no table and no edit form. */
export function Organisation() {
  const { me } = useCare();
  if (me.role !== "manager") return <Missing />;
  return (
    <div className="stack narrow">
      <h1>Organisation</h1>
      <p className="muted">These details appear on the contact page.</p>
      <OfficeDetails />
    </div>
  );
}
