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
};
export const profileFields = {
  about: "About",
  routine: "Daily routine",
  help: "What helps",
  avoid: "What to avoid",
  interests: "Interests",
};
export type Recipient = Person &
  Record<keyof typeof profileFields, string> & {
    id: string;
    owner: string;
    area: string;
    contact: string;
    phone: string;
  };
export const statuses = {
  pending: "Pending approval",
  open: "Open",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  replacement: "Replacement needed",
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
  report?: {
    impression: string;
    minutes: number;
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
export type View = {
  me: Member | null;
  people: Recipient[];
  members: Member[];
  visits: Visit[];
  guides: Guide[];
  messages: Message[];
  office: Office;
};
export const emptyView: View = {
  me: null,
  people: [],
  members: [],
  visits: [],
  guides: [],
  messages: [],
  office: { address: "", hours: "", phone: "", email: "" },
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
  return v.status === "open" || v.status === "replacement";
}
export function upcoming(v: Visit) {
  return (
    ["open", "confirmed", "pending", "replacement"].includes(v.status) &&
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
