"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import {
  LayoutDashboard,
  CalendarDays,
  ClipboardList,
  BookOpen,
  Users,
  Building2,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  HeartHandshake,
  LogOut,
  Menu,
  X,
  FileText,
  CheckCircle2,
  AlertCircle,
  MessagesSquare,
  CalendarPlus,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import {
  emptyView,
  fullName,
  initials,
  type Role,
  type Member,
} from "@/lib/model";
import {
  useCare,
  Context,
  Btn,
  Link,
  Card,
  type Result,
  type Data,
} from "./ui";
import { Login, Register, Recovery, Code } from "./auth";
import { Emergency, About, Privacy, Contact, Guides, Account } from "./general";
import { Dashboard, People, Profile, Request } from "./home";
import { Feed, Schedule, VisitDetails, Reports } from "./visits";
import { Coordination, Suggest, Organisation } from "./manager";

type NavItem = [string, string, LucideIcon];
const pages: Record<Role, NavItem[]> = {
  volunteer: [
    ["feed", "Community task feed", ClipboardList],
    ["schedule", "My visits", CalendarDays],
    ["guides", "Guidelines", BookOpen],
  ],
  family: [
    ["people", "People", Users],
    ["request", "Request a visit", CalendarPlus],
    ["schedule", "Visit schedule", CalendarDays],
    ["reports", "Visit reports", FileText],
  ],
  manager: [
    ["coordination", "Coordination", ClipboardList],
    ["people", "Recipient profiles", Users],
    ["organisation", "Organisation", Building2],
    ["messages", "Messages", MessagesSquare],
    ["guides", "Guidelines", BookOpen],
  ],
};
const links = [
  ["about", "About us"],
  ["contact", "Contact"],
  ["emergency", "Emergency contact"],
  ["privacy", "Privacy"],
];
const publicPages: Record<string, () => React.ReactNode> = {
  login: Login,
  register: Register,
  reset: Recovery,
  emergency: Emergency,
  privacy: Privacy,
  about: About,
  contact: Contact,
};
const privatePages: Record<string, () => React.ReactNode> = {
  dashboard: Dashboard,
  account: Account,
  guides: Guides,
  guide: Guides,
  emergency: Emergency,
  privacy: Privacy,
  contact: Contact,
  people: People,
  person: Profile,
  edit: Profile,
  request: Request,
  schedule: Schedule,
  visit: VisitDetails,
  report: VisitDetails,
  cancel: VisitDetails,
  decline: VisitDetails,
  reports: Reports,
  feed: Feed,
  coordination: Coordination,
  suggest: Suggest,
  organisation: Organisation,
  messages: Organisation,
  recovery: Code,
};
function Header({ onToggle, open }: { onToggle: () => void; open: boolean }) {
  const { me, route } = useCare(),
    [menu, setMenu] = useState(false);
  useEffect(() => {
    setMenu(false);
  }, [route]);
  const Toggle = open ? PanelLeftClose : PanelLeftOpen;
  return (
    <header className="top">
      {me && (
        <button
          className="square"
          onClick={onToggle}
          title={open ? "Collapse sidebar" : "Expand sidebar"}
          aria-label={open ? "Collapse sidebar" : "Expand sidebar"}
          aria-controls="sidebar"
          aria-expanded={open}
        >
          <Toggle />
        </button>
      )}
      <Link kind="logo" to={me ? "dashboard" : "login"}>
        <HeartHandshake strokeWidth={2.2} />
        CareConnect
      </Link>
      <nav aria-label="Main" className="toplinks">
        {!me &&
          links.slice(0, 2).map(([to, label]) => (
            <Link
              key={to}
              to={to}
              kind="navlink"
              aria-current={route === to ? "page" : undefined}
            >
              {label}
            </Link>
          ))}
        <Link
          to="emergency"
          kind="emergency btn"
          aria-label="Emergency contact"
          title="Emergency contact"
        >
          <Phone size={18} />
          <span>Emergency contact</span>
        </Link>
        {me ? (
          <Link
            to="account"
            kind="accountLink"
            title="Account"
            aria-label={"Account, " + fullName(me)}
          >
            <span className="avatar">{initials(me)}</span>
            <span>{fullName(me)}</span>
          </Link>
        ) : (
          <>
            <Link
              to={route === "login" ? "register" : "login"}
              kind="btn secondary publicAction"
            >
              {route === "login" ? "Create account" : "Sign in"}
            </Link>
            <button
              className="square mobile"
              onClick={() => setMenu(!menu)}
              aria-label="Navigation"
              aria-expanded={menu}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </>
        )}
      </nav>
      {menu && (
        <nav className="mobileMenu" onClick={() => setMenu(false)}>
          {[...links, ["login", "Sign in"], ["register", "Create account"]].map(
            ([to, name]) => (
              <Link key={to} to={to}>
                {name}
              </Link>
            ),
          )}
        </nav>
      )}
    </header>
  );
}
function Sidebar({ open, close }: { open: boolean; close: () => void }) {
  const { me, run, go, view, route } = useCare();
  const items: NavItem[] = [["dashboard", "Dashboard", LayoutDashboard]];
  if (me.role === "manager" && me.status !== "approved")
    items.push(["contact", "Contact", MessagesSquare]);
  else items.push(...pages[me.role]);
  const active =
    (
      {
        edit: "people",
        person: "people",
        suggest: "coordination",
        guide: "guides",
        report: "schedule",
        cancel: "schedule",
        decline: "schedule",
        visit: me.role === "manager" ? "coordination" : "schedule",
      } as Record<string, string>
    )[route] || route;
  const unread = view.messages.filter((m) => !m.read).length;
  return (
    <>
      {open && (
        <button
          aria-label="Close navigation"
          className="scrim"
          onClick={close}
        />
      )}
      <aside id="sidebar" className={open ? "" : "compact"}>
        <nav aria-label="Account navigation" onClick={close}>
          {items.map(([to, label, Icon]) => (
            <Link
              key={to}
              to={to}
              title={label}
              aria-label={label}
              kind="navitem"
              aria-current={active === to ? "page" : undefined}
            >
              <Icon />
              <span>{label}</span>
              {!!unread && to === "messages" && <b>{unread}</b>}
            </Link>
          ))}
          <hr />
          <Link
            to="account"
            kind="navitem"
            title="Account"
            aria-label="Account"
            aria-current={route === "account" ? "page" : undefined}
          >
            <UserRound />
            <span>Account</span>
          </Link>
          <button
            className="navitem"
            title="Sign out"
            aria-label="Sign out"
            onClick={async () => {
              if (await run("logout")) go("login");
            }}
          >
            <LogOut />
            <span>Sign out</span>
          </button>
        </nav>
      </aside>
    </>
  );
}
function Footer() {
  return (
    <footer>
      <span>© {new Date().getFullYear()} CareConnect</span>
      <nav aria-label="Footer">
        {links.map(([to, name]) => (
          <Link to={to} key={to}>
            {name}
          </Link>
        ))}
      </nav>
    </footer>
  );
}
async function request(action?: string, body: Data = {}): Promise<Result> {
  const res = await fetch(
    "/api/care",
    action
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, body }),
        }
      : { cache: "no-store" },
  );
  const result = (await res.json()) as Result & { error?: string };
  if (!res.ok) throw new Error(result.error || "Please try again.");
  return result;
}
export default function App() {
  const [view, setView] = useState(emptyView),
    [path, setPath] = useState(""),
    [busy, setBusy] = useState(false);
  const [code, setCode] = useState(""),
    [dark, setDark] = useState(false),
    [open, setOpen] = useState(true),
    [small, setSmall] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    error: boolean;
  } | null>(null);
  const generation = useRef(0),
    working = useRef(false);
  const notify = useCallback(
    (message: string, error = false) => setToast({ message, error }),
    [],
  );
  const refresh = useCallback(async () => {
    if (working.current) return;
    const seq = ++generation.current;
    try {
      const r = await request();
      if (seq === generation.current) setView(r.view);
    } catch {
      if (seq === generation.current)
        notify("Couldn’t load your account. Refresh to try again.", true);
    }
  }, [notify]);
  useEffect(() => {
    const sync = () => {
      setPath(location.hash.slice(1));
      window.scrollTo(0, 0);
    };
    const query = matchMedia("(max-width: 760px)");
    const screen = () => {
      setSmall(query.matches);
      setOpen(!query.matches && localStorage.getItem("care-side") !== "closed");
    };
    screen();
    sync();
    refresh();
    setDark(localStorage.getItem("care-theme") === "dark");
    const focus = () => {
      if (!document.hidden) refresh();
    };
    const interval = setInterval(focus, 60000);
    window.addEventListener("hashchange", sync);
    query.addEventListener("change", screen);
    document.addEventListener("visibilitychange", focus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("hashchange", sync);
      query.removeEventListener("change", screen);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [refresh]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.error ? 7500 : 3500);
    return () => clearTimeout(t);
  }, [toast]);
  const [raw, keyId = ""] = path.split("/");
  const me = view.me;
  const pending = me?.role === "manager" && me.status !== "approved";
  let route = me
    ? Object.hasOwn(privatePages, raw)
      ? raw
      : "dashboard"
    : Object.hasOwn(publicPages, raw)
      ? raw
      : "login";
  if (route === "recovery" && !code) route = "dashboard";
  if (
    pending &&
    !["account", "emergency", "privacy", "recovery", "contact"].includes(route)
  )
    route = "dashboard";
  useEffect(() => {
    if (route !== "recovery") setCode("");
    document.title =
      (document.querySelector("main h1")?.textContent || "CareConnect") +
      " · CareConnect";
    if (small) setOpen(false);
  }, [route, keyId, small]);
  useEffect(() => {
    if (!small || !open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [small, open]);
  async function run(action: string, body: Data = {}) {
    if (working.current) return;
    working.current = true;
    generation.current++;
    setBusy(true);
    setToast(null);
    try {
      const data = await request(action, body);
      setView(data.view);
      if (data.code) setCode(data.code);
      if (!data.view.me) setCode("");
      return data;
    } catch (e) {
      notify(
        e instanceof Error ? e.message : "Couldn’t save. Please try again.",
        true,
      );
    } finally {
      setBusy(false);
      working.current = false;
    }
  }
  const go = (s: string) => {
    location.hash = s;
    setPath(s);
    window.scrollTo(0, 0);
  };
  const toggleTheme = () => {
    setDark(!dark);
    localStorage.setItem("care-theme", dark ? "light" : "dark");
  };
  const toggle = () => {
    setOpen(!open);
    if (!small) localStorage.setItem("care-side", open ? "closed" : "open");
  };
  const Page = (me ? privatePages : publicPages)[route];
  return (
    <Context.Provider
      value={{
        view,
        me: me as Member,
        route,
        keyId,
        busy,
        code,
        dark,
        go,
        run,
        notify,
        refresh,
        clearCode: () => setCode(""),
        toggleTheme,
      }}
    >
      <div
        className={
          "app" +
          (dark && me ? " dark" : "") +
          (me ? " signed" : " public") +
          (open ? " expanded" : " collapsed")
        }
      >
        <a
          className="skip"
          href="#content"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById("content")?.focus();
          }}
        >
          Skip to content
        </a>
        <Header open={open} onToggle={toggle} />
        {me && (
          <Sidebar
            open={open}
            close={() => {
              if (small) setOpen(false);
            }}
          />
        )}
        <main
          id="content"
          tabIndex={-1}
          className={route}
          key={route + keyId + (me?.id || "")}
        >
          <div className="stack content">
            {pending && route === "dashboard" ? (
              <>
                <h1>
                  {me.status === "declined"
                    ? "Application declined"
                    : "Waiting for approval"}
                </h1>
                <Card>
                  <p>
                    {me.status === "declined"
                      ? "Contact the managers about your application."
                      : "Another manager needs to review your account."}
                  </p>
                  <Btn onClick={refresh} kind="secondary">
                    Check status
                  </Btn>
                </Card>
              </>
            ) : (
              <Page />
            )}
          </div>
        </main>
        {!me && <Footer />}
        {toast && (
          <div
            role={toast.error ? "alert" : "status"}
            className={"toast" + (toast.error ? " error" : "")}
          >
            {toast.error ? <AlertCircle /> : <CheckCircle2 />}
            <span>{toast.message}</span>
            <button aria-label="Dismiss" onClick={() => setToast(null)}>
              <X size={20} />
            </button>
          </div>
        )}
      </div>
    </Context.Provider>
  );
}
