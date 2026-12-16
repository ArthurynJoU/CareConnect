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
  Menu,
  X,
  FileText,
  CheckCircle2,
  AlertCircle,
  CalendarPlus,
  ChevronRight,
  Ellipsis,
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
  Btn,
  Context,
  Card,
  Link,
  Missing,
  type Result,
  type Data,
} from "./ui";
import { Login, Register, Thanks } from "./auth";
import { Emergency, About, Privacy, Contact, Guides, Account, Welcome } from "./general";
import { Dashboard, People, Profile, Request } from "./home";
import { Feed, Schedule, VisitDetails, Reports } from "./visits";
import { Coordination, Suggest, Organisation, VolunteerProfile } from "./manager";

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
    ["guides", "Guidelines", BookOpen],
  ],
};
/**
 * Phone (up to 760 px): a bottom tab bar instead of the sidebar, with the same items and icons
 * but short labels. At most 4 tabs (24 px labels do not fit 5 at 375 px): a role with more
 * items gets 3 tabs and "More", which opens a page with the rest (full names, same icons).
 */
const tabs: Record<Role, { main: [string, string][]; more: string[] }> = {
  volunteer: {
    main: [["dashboard", "Home"], ["feed", "Tasks"], ["schedule", "Visits"], ["guides", "Guide"]],
    more: [],
  },
  family: {
    main: [["dashboard", "Home"], ["request", "Request"], ["schedule", "Visits"]],
    more: ["people", "reports"],
  },
  manager: {
    main: [["dashboard", "Home"], ["coordination", "Tasks"], ["people", "People"]],
    more: ["organisation", "guides"],
  },
};
/** All menu items of a role: Dashboard and the role's pages (sidebar order). */
const menuOf = (role: Role): NavItem[] => [
  ["dashboard", "Dashboard", LayoutDashboard],
  ...pages[role],
];
/** Which menu item is marked for a route (sidebar and tab bar). */
function activeOf(route: string, role: Role) {
  return (
    (
      {
        edit: "people",
        person: "people",
        suggest: "coordination",
        volunteer: "coordination",
        guide: "guides",
        report: "schedule",
        cancel: "schedule",
        cancelled: "schedule",
        reschedule: "schedule",
        decline: "schedule",
        reject: "coordination",
        visit: role === "manager" ? "coordination" : "schedule",
      } as Record<string, string>
    )[route] || route
  );
}
function TabBar() {
  const { me, route } = useCare();
  const { main, more } = tabs[me.role];
  const icons = Object.fromEntries(menuOf(me.role).map(([to, , Icon]) => [to, Icon]));
  const active = activeOf(route, me.role);
  const items: [string, string, LucideIcon][] = main.map(([to, label]) => [to, label, icons[to]]);
  if (more.length) items.push(["more", "More", Ellipsis]);
  const current = route === "more" || more.includes(active) ? "more" : active;
  return (
    <nav className="tabbar" aria-label="Main navigation">
      {items.map(([to, label, Icon]) => (
        <Link
          key={to}
          to={to}
          kind="tab"
          aria-current={current === to ? "page" : undefined}
        >
          <Icon aria-hidden />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}
/** "More" on the phone: the menu items that have no tab, with their full names. */
function More() {
  const { me } = useCare();
  const items = menuOf(me.role).filter(([to]) => tabs[me.role].more.includes(to));
  if (!items.length) return <Missing />;
  return (
    <>
      <h1>More</h1>
      <Card className="lines">
        {items.map(([to, label, Icon]) => (
          <Link key={to} to={to} kind="line">
            <Icon aria-hidden />
            <strong className="grow">{label}</strong>
            <ChevronRight aria-hidden />
          </Link>
        ))}
      </Card>
    </>
  );
}
const links = [
  ["about", "About us"],
  ["contact", "Contact"],
  ["emergency", "Emergency contact"],
  ["privacy", "Privacy"],
];
const publicPages: Record<string, () => React.ReactNode> = {
  welcome: Welcome,
  login: Login,
  register: Register,
  thanks: Thanks,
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
  cancelled: VisitDetails,
  reschedule: VisitDetails,
  decline: VisitDetails,
  reports: Reports,
  feed: Feed,
  coordination: Coordination,
  suggest: Suggest,
  volunteer: VolunteerProfile,
  organisation: Organisation,
  reject: VisitDetails,
  more: More,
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
      <Link kind="logo" to={me ? "dashboard" : "welcome"}>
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
          <span className="long">Emergency contact</span>
          {/* Phone: shortened, without the icon */}
          <span className="short">Emergency</span>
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
  // Account and Log out are not here: the name in the header opens the account page.
  const { me, route } = useCare();
  const items = menuOf(me.role);
  const active = activeOf(route, me.role);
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
            </Link>
          ))}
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
/** On every page, below the header. */
const DemoNotice = () => (
  <p className="demoNotice">
    Demo prototype for a university course. Do not enter real personal data.
  </p>
);
/**
 * Shown until the first answer of GET /api/care: before it, the app does not know who is signed
 * in, and the server never sees the part of the address after "#". So no page is shown yet.
 */
function Starting({ failed, retry }: { failed: boolean; retry: () => void }) {
  return (
    <div className="app public">
      <header className="top">
        <span className="logo">CareConnect</span>
      </header>
      <DemoNotice />
      <main className="starting">
        {failed ? (
          <div role="alert" className="stack">
            <h1>Couldn’t load CareConnect</h1>
            <p>Check your internet connection and try again.</p>
            <Btn onClick={retry}>Try again</Btn>
          </div>
        ) : (
          <p role="status" className="startingText muted">
            Loading…
          </p>
        )}
      </main>
    </div>
  );
}
export default function App() {
  const [view, setView] = useState(emptyView),
    [start, setStart] = useState<"loading" | "failed" | "ready">("loading"),
    [path, setPath] = useState(""),
    [busy, setBusy] = useState(false);
  const [dark, setDark] = useState(false),
    [open, setOpen] = useState(true),
    [small, setSmall] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    error: boolean;
  } | null>(null);
  const generation = useRef(0),
    working = useRef(false),
    loaded = useRef(false); // the first view has arrived
  const notify = useCallback(
    (message: string, error = false) => setToast({ message, error }),
    [],
  );
  const refresh = useCallback(async () => {
    if (working.current) return;
    const seq = ++generation.current;
    try {
      const r = await request();
      if (seq === generation.current) {
        setView(r.view);
        loaded.current = true;
        setStart("ready");
      }
    } catch {
      if (seq !== generation.current) return;
      if (loaded.current)
        notify("Couldn’t load your account. Refresh to try again.", true);
      else setStart("failed");
    }
  }, [notify]);
  useEffect(() => {
    const sync = () => {
      const next = location.hash.slice(1);
      setPath(next);
      window.scrollTo(0, 0);
      // Opening the dashboard always shows fresh data (e.g. a new suggestion from a manager).
      if (next === "dashboard") refresh();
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
    // Also when the window gets focus again: two windows side by side never become "hidden".
    window.addEventListener("focus", focus);
    query.addEventListener("change", screen);
    document.addEventListener("visibilitychange", focus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("focus", focus);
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
  // Only approved accounts (and relatives) can sign in, so there is no "waiting" screen here.
  const route = me
    ? Object.hasOwn(privatePages, raw)
      ? raw
      : "dashboard"
    : Object.hasOwn(publicPages, raw)
      ? raw
      : "welcome";
  useEffect(() => {
    if (start !== "ready") return; // the page and its h1 are not there yet
    document.title =
      (document.querySelector("main h1")?.textContent || "CareConnect") +
      " · CareConnect";
    if (small) setOpen(false);
  }, [route, keyId, small, start]);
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
  if (start !== "ready")
    return (
      <Starting
        failed={start === "failed"}
        retry={() => {
          setStart("loading");
          refresh();
        }}
      />
    );
  const Page = (me ? privatePages : publicPages)[route];
  return (
    <Context.Provider
      value={{
        view,
        me: me as Member,
        route,
        keyId,
        busy,
        dark,
        go,
        run,
        notify,
        refresh,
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
        <DemoNotice />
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
            <Page />
          </div>
        </main>
        {!me && <Footer />}
        {me && <TabBar />}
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
