import { z } from "zod";
import {
  defaultGuides,
  emptyView,
  impressions,
  isDue,
  isOpen,
  type Member,
  type View,
  type Visit,
  type Recipient,
} from "./model";

type Account = Member & { hash: string; salt: string; recovery: string };
// `options` (city and skill lists) come from PostgreSQL, so they are not stored in D1.
export type Records = Omit<View, "me" | "members" | "options"> & {
  accounts: Account[];
  sessions: { user: string; hash: string; expires: number }[];
};
export function initial(): Records {
  const { me, members, options, ...values } = structuredClone(emptyView);
  return {
    ...values,
    accounts: [],
    sessions: [],
    guides: structuredClone(defaultGuides),
  };
}
const id = () => crypto.randomUUID();
const encode = (value: string) => new TextEncoder().encode(value);
const hex = (input: ArrayBuffer) =>
  Array.from(new Uint8Array(input), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
export async function digest(value: string) {
  return hex(await crypto.subtle.digest("SHA-256", encode(value)));
}
export async function passwordHash(secret: string, salt: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encode(secret),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  return hex(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        iterations: 100000,
        salt: encode(salt),
      },
      key,
      256,
    ),
  );
}
const short = z.string().trim().min(1, "Fill in all required fields.").max(160);
const note = z.string().trim().max(2500).default("");
const email = z
  .string()
  .trim()
  .email("Enter a valid email address.")
  .max(254)
  .toLowerCase();
const tel = z
  .string()
  .trim()
  .max(30)
  .regex(/^\+?[0-9 ()-]{5,30}$/, "Enter a valid phone number.")
  .refine(
    (v) => v.replace(/\D/g, "").length >= 5,
    "Enter a valid phone number.",
  );
const password = z.string().min(8, "Use at least 8 characters.").max(128);
const name = { first: short, last: short };
const details = z.object({
  ...name,
  email,
  phone: tel.or(z.literal("")).default(""),
  area: z.string().trim().max(160).default(""),
  skills: note,
});
const recipient = z.object({
  ...name,
  area: short,
  contact: short,
  phone: tel,
  about: note,
  routine: note,
  help: note,
  avoid: note,
  interests: note,
  mustKnow: note,
});
const request = z.object({
  recipient: short,
  title: short,
  description: note,
  skills: note,
  start: z.number().int().positive().max(8640000000000000),
  minutes: z.number().int().min(1).max(1440),
  area: short,
  address: short,
});
export class Validation extends Error {}
function check(
  ok: unknown,
  message = "You don’t have access to this action.",
): asserts ok {
  if (!ok) throw new Validation(message);
}
function publicMember(a: Account): Member {
  const { salt, hash, recovery, ...data } = a;
  return data;
}
export function identify(d: Records, hash: string) {
  const session = d.sessions.find(
    (s) => s.hash === hash && s.expires > Date.now(),
  );
  return d.accounts.find((u) => u.id === session?.user);
}
export function visible(d: Records, a?: Account): View {
  if (!a) return { ...emptyView, office: d.office };
  const manager = a.role === "manager" && a.status === "approved",
    family = a.role === "family",
    vol = a.role === "volunteer";
  const assigned = (v: Visit) => v.volunteer === a.id;
  const mine = (p: Recipient) => p.owner === a.id;
  const people = d.people.filter(
    (p) =>
      manager ||
      mine(p) ||
      d.visits.some(
        (v) => assigned(v) && v.recipient === p.id && v.status === "confirmed",
      ),
  );
  const visits = d.visits
    .filter(
      (v) =>
        manager ||
        (family && people.some((p) => p.id === v.recipient)) ||
        (vol &&
          (assigned(v) ||
            v.previous.includes(a.id) ||
            (isOpen(v) && v.start > Date.now()))),
    )
    .map((v) => {
      if (manager) return v;
      const active = assigned(v) && v.status === "confirmed";
      if (vol && v.previous.includes(a.id) && !assigned(v)) {
        return {
          ...v,
          status: "cancelled" as const,
          offers: [],
          previous: [],
          report: undefined,
          recipient: "",
          volunteer: "",
          reason: "",
          handover: "",
          address: "",
        };
      }
      return {
        ...v,
        address: family || active ? v.address : "",
        reason: "",
        handover: active ? v.handover : "",
        offers: v.offers.filter((x) => x === a.id),
        previous: [],
        recipient: family || active ? v.recipient : "",
      };
    })
    .sort((l, r) => l.start - r.start);
  const members = d.accounts
    .filter(
      (u) => manager || (family && visits.some((v) => v.volunteer === u.id)),
    )
    .map((u) =>
      manager
        ? publicMember(u)
        : {
            ...publicMember(u),
            phone: "",
            email: "",
            skills: "",
            area: "",
          },
    );
  return {
    me: publicMember(a),
    people,
    visits,
    members,
    guides: d.guides,
    messages: manager ? d.messages : [],
    office: d.office,
    options: structuredClone(emptyView.options),
  };
}
type Result = {
  account?: Account;
  session?: string;
  code?: string;
  target?: string;
  clear?: boolean;
};
const approve = z.enum(["approved", "declined"]);
export async function act(
  d: Records,
  sessionHash: string,
  action: string,
  b: Record<string, unknown>,
): Promise<Result> {
  const now = Date.now();
  d.sessions = d.sessions.filter((s) => s.expires > now);
  const me = identify(d, sessionHash);
  const accountFor = (address: unknown) => {
    const value = email.parse(address);
    return d.accounts.find((a) => a.email === value);
  };
  async function login(a: Account, code?: string) {
    const session = id() + id();
    d.sessions = d.sessions.filter((s) => s.hash !== sessionHash).slice(-99);
    d.sessions.push({
      user: a.id,
      hash: await digest(session),
      expires: now + 7 * 86400000,
    });
    return { account: a, session, code };
  }
  if (action === "logout") {
    d.sessions = d.sessions.filter((s) => s.hash !== sessionHash);
    return { clear: true };
  }
  if (action === "contact") {
    const input = z.object({ name: short, email, body: note }).parse(b);
    check(input.body, "Enter a message.");
    d.messages.unshift({ ...input, id: id(), time: now, read: false });
    return { account: me };
  }
  if (action === "register") {
    const fields = details.parse(b);
    check(b.agree === true, "Read and accept the privacy notice.");
    check(
      !accountFor(fields.email),
      "This email is already registered. Sign in or use a different email.",
    );
    const role = z.enum(["family", "volunteer", "manager"]).parse(b.role);
    const status =
      role === "family" ||
      (role === "manager" &&
        !d.accounts.some(
          (a) => a.role === "manager" && a.status === "approved",
        ))
        ? "approved"
        : "pending";
    const salt = id(),
      code = id();
    const account: Account = {
      ...fields,
      id: id(),
      role,
      joined: now,
      status,
      salt,
      hash: await passwordHash(password.parse(b.password), salt),
      recovery: await digest(code),
    };
    if (role === "family" && b.person)
      d.people.push({
        ...recipient.parse(b.person),
        owner: account.id,
        id: id(),
      });
    d.accounts.push(account);
    return login(account, code);
  }
  if (action === "login") {
    const a = accountFor(b.email);
    const hash = await passwordHash(
      z.string().max(128).parse(b.password),
      a?.salt || id(),
    );
    check(a && hash === a.hash, "Email or password is incorrect.");
    return login(a);
  }
  if (action === "reset") {
    const a = accountFor(b.email);
    check(
      a && a.recovery === (await digest(short.parse(b.code))),
      "The email or recovery code is incorrect.",
    );
    a.salt = id();
    a.hash = await passwordHash(password.parse(b.password), a.salt);
    d.sessions = d.sessions.filter((s) => s.user !== a.id);
    const code = id();
    a.recovery = await digest(code);
    return login(a, code);
  }
  check(me, "Sign in to continue.");
  const manager = me.role === "manager" && me.status === "approved";
  const family = me.role === "family";
  const volunteer = me.role === "volunteer" && me.status === "approved";
  const owned = (pid: unknown) =>
    d.people.find((p) => p.id === pid && p.owner === me.id);
  let target: string | undefined;
  const v = d.visits.find((v) => v.id === b.id);
  switch (action) {
    case "settings": {
      const fields = details.parse(b);
      check(
        !d.accounts.some((a) => a.id !== me.id && a.email === fields.email),
        "This email is already in use.",
      );
      Object.assign(me, fields);
      break;
    }
    case "password":
    case "newCode": {
      check(
        me.hash ===
          (await passwordHash(z.string().max(128).parse(b.current), me.salt)),
        "Your current password is incorrect.",
      );
      if (action === "newCode") {
        const code = id();
        me.recovery = await digest(code);
        return { account: me, code };
      }
      me.salt = id();
      me.hash = await passwordHash(password.parse(b.password), me.salt);
      d.sessions = d.sessions.filter(
        (s) => s.user !== me.id || s.hash === sessionHash,
      );
      break;
    }
    case "delete": {
      check(
        me.hash ===
          (await passwordHash(z.string().max(128).parse(b.password), me.salt)),
        "Your password is incorrect.",
      );
      d.visits = d.visits.filter((v) => !owned(v.recipient));
      d.people = d.people.filter((p) => p.owner !== me.id);
      for (const visit of d.visits) {
        visit.offers = visit.offers.filter((x) => x !== me.id);
        visit.previous = visit.previous.filter((x) => x !== me.id);
        if (visit.volunteer === me.id) {
          visit.volunteer = "";
          if (visit.status === "confirmed") visit.status = "replacement";
        }
      }
      d.messages = d.messages.filter((m) => m.email !== me.email);
      d.accounts = d.accounts.filter((a) => a !== me);
      d.sessions = d.sessions.filter((s) => s.user !== me.id);
      return { clear: true };
    }
    case "person": {
      check(family);
      const fields = recipient.parse(b);
      if (b.id) {
        const p = owned(b.id);
        check(p);
        Object.assign(p, fields);
        target = p.id;
      } else {
        target = id();
        d.people.push({ ...fields, id: target, owner: me.id });
      }
      break;
    }
    case "publish": {
      check(family && owned(b.recipient));
      const info = request.parse(b);
      check(info.start > now, "Choose a date and time in the future.");
      target = id();
      d.visits.push({
        ...info,
        id: target,
        status: "pending",
        volunteer: "",
        previous: [],
        offers: [],
        reason: "",
        handover: "",
      });
      break;
    }
    case "review": {
      check(manager && v?.status === "pending");
      const status = approve.parse(b.status);
      if (status === "approved")
        check(v.start > now, "This visit is in the past.");
      v.status = status === "approved" ? "open" : "declined";
      break;
    }
    case "approve": {
      const a = d.accounts.find((x) => x.id === b.id);
      check(manager && a && a.status === "pending");
      a.status = approve.parse(b.status);
      break;
    }
    case "suggest": {
      check(manager && v && isOpen(v) && v.start > now);
      const offers = z.array(short).min(1).parse(b.offers);
      check(
        offers.every(
          (x) =>
            !v.previous.includes(x) &&
            d.accounts.some(
              (a) =>
                a.id === x && a.role === "volunteer" && a.status === "approved",
            ),
        ),
      );
      v.offers = Array.from(new Set([...v.offers, ...offers]));
      break;
    }
    case "accept": {
      check(volunteer, "A manager needs to approve your account first.");
      check(
        v && isOpen(v) && v.start > now && !v.previous.includes(me.id),
        "This visit is no longer available.",
      );
      check(
        !d.visits.some(
          (x) =>
            x.volunteer === me.id &&
            x.status === "confirmed" &&
            x.start < v.start + v.minutes * 60000 &&
            v.start < x.start + x.minutes * 60000,
        ),
        "You already have a visit at this time.",
      );
      v.status = "confirmed";
      v.volunteer = me.id;
      v.offers = [];
      break;
    }
    case "decline": {
      check(v && v.offers.includes(me.id));
      v.offers = v.offers.filter((x) => x !== me.id);
      break;
    }
    case "cancel": {
      check(
        v &&
          (owned(v.recipient) || v.volunteer === me.id) &&
          ["pending", "confirmed", "open", "replacement"].includes(v.status),
      );
      if (volunteer) {
        check(!isDue(v), "This visit has ended.");
        v.reason = note.parse(b.reason);
        check(v.reason, "Enter a reason.");
        v.handover = note.parse(b.handover);
        v.previous.push(me.id);
        v.volunteer = "";
        v.status = "replacement";
      } else v.status = "cancelled";
      v.offers = [];
      break;
    }
    case "report": {
      check(
        v && volunteer && v.volunteer === me.id && isDue(v),
        "You can report a visit after it ends.",
      );
      const fields = z
        .object({
          minutes: z.number().int().min(1).max(1440),
          impression: z.enum(impressions),
          notes: note,
        })
        .parse(b);
      v.report = { ...fields, submitted: now, feedback: "" };
      v.status = "completed";
      v.handover = "";
      break;
    }
    case "feedback": {
      check(v?.report && owned(v.recipient));
      v.report.feedback = note.parse(b.feedback);
      break;
    }
    case "guide": {
      check(manager);
      const fields = z.object({ title: short, body: note }).parse(b);
      check(fields.body, "Enter the guideline text.");
      if (b.id) {
        const g = d.guides.find((g) => g.id === b.id);
        check(g);
        Object.assign(g, fields);
      } else d.guides.push({ ...fields, id: id() });
      break;
    }
    case "deleteGuide": {
      check(manager);
      d.guides = d.guides.filter((g) => g.id !== b.id);
      break;
    }
    case "office": {
      check(manager);
      d.office = z
        .object({
          address: note,
          hours: note,
          phone: tel.or(z.literal("")),
          email: email.or(z.literal("")),
        })
        .parse(b);
      break;
    }
    case "read": {
      const m = d.messages.find((m) => m.id === b.id);
      check(manager && m);
      m.read = !m.read;
      break;
    }
    default:
      throw new Validation("Unknown action.");
  }
  return { account: me, target };
}
