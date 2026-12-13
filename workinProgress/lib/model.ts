export const roles = {
  family: "Family member or friend",
  volunteer: "Volunteer",
  manager: "Manager",
};
export type Role = keyof typeof roles;
export type Person = { first: string; last: string };
export const fullName = (p?: Person) => (p ? [p.first, p.last].join(" ") : "");
export const initials = (p: Person) => (p.first[0] + p.last[0]).toUpperCase();
export type Member = Person & {
  id: string;
  role: Role;
  joined: number;
  status: "pending" | "approved" | "declined";
  email: string;
  phone: string;
  area: string;
  skills: string;
  // Volunteers stored in PostgreSQL (users, volunteers, volunteer_skills) also have these:
  city?: string;
  gender?: Gender;
  birthYear?: number;
  /** Names from the skills table, e.g. ["Patience", "Reading aloud"] */
  skillList?: string[];
  interests?: string;
  motivation?: string;
  /** Hours counted (volunteer_stats.hours_counted) */
  hours?: number;
  // Managers stored in PostgreSQL (managers, manager_cities) also have these:
  /** The cities this manager is responsible for */
  cities?: string[];
  /** managers.can_approve_managers */
  canApproveManagers?: boolean;
};
/** Volunteers and relatives stored in PostgreSQL have ids like "pg:4" (users.id 4). */
export const isPostgresMember = (m: Pick<Member, "id">) => m.id.startsWith("pg:");
export const genders = { female: "Female", male: "Male", other: "Other" };
export type Gender = keyof typeof genders;
export const profileFields = {
  about: "About",
  routine: "Daily routine",
  help: "What helps",
  avoid: "What to avoid",
  interests: "Topics they enjoy", // care_recipients.topics_enjoyed
  mustKnow: "Anything a volunteer must know?", // care_recipients.must_know
};
/** care_recipient_relatives.relationship ("You are his or her") */
export const relationships = {
  son: "Son",
  daughter: "Daughter",
  spouse: "Spouse",
  grandchild: "Grandchild",
  other: "Other",
};
export type Relationship = keyof typeof relationships;
/** care_recipients.preferred_volunteer_gender */
export const preferredGenders = {
  any: "No preference",
  female: "Female",
  male: "Male",
};
/** care_recipients.preferred_volunteer_age */
export const preferredAges = {
  any: "No preference",
  under_30: "Under 30",
  "30_to_60": "30 to 60",
  over_60: "Over 60",
};
/** Age from the birth year only (the exact birthday is not stored). */
export const ageFrom = (birthYear?: number) =>
  birthYear ? new Date().getFullYear() - birthYear : undefined;
export type Recipient = Person &
  Record<keyof typeof profileFields, string> & {
    id: string;
    owner: string;
    area: string;
    contact: string;
    phone: string;
    // People stored in PostgreSQL (care_recipients, care_recipient_relatives) also have these:
    city?: string;
    birthYear?: number;
    relationship?: Relationship;
    preferredGender?: keyof typeof preferredGenders;
    preferredAge?: keyof typeof preferredAges;
  };
export const statuses = {
  pending: "Pending approval",
  open: "Open",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  replacement: "Replacement needed",
  // PostgreSQL: the relative or manager changed the time and the volunteer lost the slot.
  rescheduled: "Rescheduled",
  completed: "Completed",
  declined: "Declined",
};
export const activities = [
  "Walk outside",
  "Music",
  "Conversation and coffee",
  "Reading together",
  "Something else",
];
export const impressions = ["Positive", "Mixed", "Challenging"] as const;
/** visit_reports.duration_result */
export const durationResults = {
  as_planned: "As planned",
  shorter: "Shorter",
  longer: "Longer",
};
export type DurationResult = keyof typeof durationResults;
export type Visit = {
  id: string;
  recipient: string;
  title: string;
  description: string;
  skills: string;
  start: number;
  minutes: number;
  area: string;
  address: string;
  status: keyof typeof statuses;
  volunteer: string;
  offers: string[];
  previous: string[];
  reason: string;
  handover: string;
  /** The manager's note on a suggestion (visit_suggestions.note) */
  note?: string;
  report?: {
    impression: string;
    /** Time spent (older reports kept in D1) */
    minutes?: number;
    /** As planned, shorter or longer (reports in PostgreSQL) */
    duration?: DurationResult;
    notes: string;
    feedback: string;
    submitted: number;
  };
};
export type Guide = { id: string; title: string; body: string };
export type Message = {
  id: string;
  name: string;
  email: string;
  body: string;
  time: number;
  read: boolean;
};
export type Office = {
  address: string;
  hours: string;
  phone: string;
  email: string;
};
/** Decided: the organisation's details are fixed text in the app, no table and no edit form. */
export const officeDetails: Office = {
  address: "CareConnect office, Hauptplatz 1, 4020 Linz",
  hours: "Mon–Fri 9:00–16:00",
  phone: "+43 732 000000",
  email: "info@careconnect.example",
};
/** One volunteer from the recommender (GET /recommendations/{id}); factors are 0..1. */
export type Recommendation = {
  volunteer: string; // "pg:<users.id>"
  name: string;
  score: number;
  familiarity: number;
  sharedInterests: number;
  fitForTask: number;
  skillMatch: number;
};
/** The three answers the Suggest screen can get. */
export type Recommendations =
  | { status: "ok"; items: Recommendation[] }
  | { status: "message"; message: string } // e.g. 409: the request is not open
  | { status: "unavailable" };
export type View = {
  me: Member | null;
  people: Recipient[];
  members: Member[];
  visits: Visit[];
  guides: Guide[];
  messages: Message[];
  office: Office;
  /** Choices for the City, Skills and Activity fields, from the cities, skills and activities tables */
  options: {
    cities: string[];
    skills: string[];
    /** forWhom: "relative" = help for the family, "person" = time with the person, null = Something else */
    activities: { name: string; forWhom: "relative" | "person" | null }[];
  };
};
export const emptyView: View = {
  me: null,
  people: [],
  members: [],
  visits: [],
  guides: [],
  messages: [],
  office: { address: "", hours: "", phone: "", email: "" },
  options: { cities: [], skills: [], activities: [] },
};
export function duration(minutes: number) {
  const h = Math.floor(minutes / 60),
    m = minutes % 60;
  return [h ? h + " h" : "", m || !h ? m + " min" : ""]
    .filter(Boolean)
    .join(" ");
}
export const isDue = (v: Visit, now = Date.now()) =>
  v.status === "confirmed" && v.start + v.minutes * 60000 <= now;
export function isOpen(v: Visit) {
  return (
    v.status === "open" ||
    v.status === "replacement" ||
    v.status === "rescheduled"
  );
}
export function upcoming(v: Visit) {
  return (
    ["open", "confirmed", "pending", "replacement", "rescheduled"].includes(
      v.status,
    ) &&
    v.start + v.minutes * 60000 > Date.now()
  );
}
export const defaultGuides: Guide[] = [
  {
    id: "contact",
    title: "Emergency contacts",
    body: "Open Emergency contact for local emergency numbers and the contacts for your scheduled visits.",
  },
  {
    id: "before",
    title: "Before a visit",
    body: "Check the time and meeting point. Read the person’s profile, including their routine and preferences.",
  },
  {
    id: "during",
    title: "During a visit",
    body: "Introduce yourself and ask what the person would like to do. Give them time to respond. Respect their choice if they want to stop.",
  },
  {
    id: "privacy",
    title: "Privacy",
    body: "Keep names, addresses and visit notes private. Ask permission before taking photos.",
  },
  {
    id: "cancel",
    title: "If you can’t attend",
    body: "Open My visits, select the visit and choose Cancel visit. Add any notes the next volunteer will need.",
  },
  {
    id: "report",
    title: "After a visit",
    body: "Open the visit and submit a report. Include the time you spent together and a short note for the family.",
  },
];
