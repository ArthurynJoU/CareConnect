"use client";
import {
  createContext,
  useContext,
  useState,
  useId,
  type ReactNode,
  type ComponentProps,
  type FormEvent,
} from "react";
import {
  Eye,
  EyeOff,
  LockKeyhole,
  ChevronLeft,
  ChevronDown,
  CheckCircle2,
  Clock3,
  CircleX,
  CalendarDays,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  isDue,
  statuses,
  type View,
  type Visit,
  type Member,
  type Recommendations,
} from "@/lib/model";
export { Card };
export type Data = Record<string, unknown>;
export type Result = {
  view: View;
  target?: string;
  /** Only for the "recommendations" action (Suggest screen) */
  recommendations?: Recommendations;
};
export type AppContext = {
  view: View;
  me: Member;
  route: string;
  keyId: string;
  busy: boolean;
  dark: boolean;
  go: (route: string) => void;
  run: (action: string, body?: Data) => Promise<Result | undefined>;
  notify: (message: string, error?: boolean) => void;
  toggleTheme: () => void;
  refresh: () => void;
};
export const Context = createContext<AppContext>(null!);
export const useCare = () => useContext(Context);
export function Btn({
  kind = "",
  className = "",
  type = "button",
  ...props
}: ComponentProps<"button"> & { kind?: string }) {
  const c = useCare();
  return (
    <Button
      type={type}
      className={["btn", kind, className].join(" ")}
      {...props}
      disabled={props.disabled || c?.busy}
    />
  );
}
export function Link({
  to,
  children,
  kind = "link",
  ...props
}: { to: string; children: ReactNode; kind?: string } & ComponentProps<"a">) {
  return (
    <a className={kind} href={"#" + to} {...props}>
      {children}
    </a>
  );
}
export function Back({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} kind="link back">
      <ChevronLeft size={18} />
      {children}
    </Link>
  );
}
export function Heading({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="spread">
      <h1>{children}</h1>
      {action}
    </div>
  );
}
export function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="stack small">
      <div className="spread">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Empty({
  children,
  icon: Icon = CalendarDays,
}: {
  children: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <Card className="empty">
      <Icon size={24} />
      {children}
    </Card>
  );
}
/** " *" after the label of a required field. Hidden from screen readers: the field's
 * `required` attribute already says it. */
const Star = () => (
  <span className="req" aria-hidden="true">
    {" *"}
  </span>
);
export function Field({
  label,
  hint,
  icon: Icon,
  action,
  ...props
}: ComponentProps<"input"> & {
  label: string;
  hint?: string;
  icon?: LucideIcon;
  action?: ReactNode;
}) {
  const id = useId(),
    [show, setShow] = useState(false);
  const secret = props.type === "password";
  if (secret) Icon = LockKeyhole;
  return (
    <div className="field">
      <div className="spread">
        <label htmlFor={id}>
          {label}
          {props.required !== false && <Star />}
        </label>
        {action}
      </div>
      <div
        className={
          "control" + (Icon ? " inset" : "") + (secret ? " secret" : "")
        }
      >
        {Icon && <Icon className="innerIcon" size={20} />}
        <Input
          id={id}
          maxLength={
            secret
              ? 128
              : props.type === "email"
                ? 254
                : props.type === "tel"
                  ? 30
                  : 160
          }
          pattern={
            props.type === "tel" ? String.raw`\+?[0-9 \(\)\-]{5,30}` : undefined
          }
          title={
            props.type === "tel"
              ? "Use digits, spaces, parentheses, a plus sign or a hyphen."
              : undefined
          }
          required
          {...props}
          type={show ? "text" : props.type}
          aria-describedby={hint ? id + "hint" : undefined}
        />
        {secret && (
          <button
            className="eye"
            type="button"
            aria-label={show ? "Hide password" : "Show password"}
            onClick={() => setShow(!show)}
          >
            {show ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        )}
      </div>
      {hint && (
        <span className="muted fine" id={id + "hint"}>
          {hint}
        </span>
      )}
    </div>
  );
}
export function Area({
  label,
  ...props
}: ComponentProps<"textarea"> & { label: string }) {
  return (
    <label className="field">
      <span>
        {label}
        {props.required && <Star />}
      </span>
      <Textarea maxLength={2500} rows={3} {...props} />
    </label>
  );
}
export function Select({
  label,
  children,
  ...props
}: ComponentProps<"select"> & { label: string }) {
  return (
    <label className="field">
      <span>
        {label}
        {props.required !== false && <Star />}
      </span>
      <span className="control">
        <select required {...props}>
          {children}
        </select>
        <ChevronDown size={18} />
      </span>
    </label>
  );
}
export function Form({
  submit,
  children,
  className = "",
  ...props
}: {
  submit: (data: Record<string, string>, form: HTMLFormElement) => void;
  children: ReactNode;
} & Omit<ComponentProps<"form">, "onSubmit">) {
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    submit(Object.fromEntries(new FormData(f)) as Record<string, string>, f);
  }
  return (
    <form className={"stack " + className} onSubmit={send} {...props}>
      {/* Hidden by CSS in forms without a required field (form:not(:has([required]))) */}
      <p className="requiredNote muted">Fields marked with * are required.</p>
      {children}
    </form>
  );
}
export function Names({
  value,
  personal = false,
}: {
  value?: { first: string; last: string };
  personal?: boolean;
}) {
  return (
    <div className="pair">
      <Field
        label="First name"
        name="first"
        autoComplete={personal ? "given-name" : "off"}
        defaultValue={value?.first}
      />
      <Field
        label="Last name"
        name="last"
        autoComplete={personal ? "family-name" : "off"}
        defaultValue={value?.last}
      />
    </div>
  );
}
export function Status({ v }: { v: Visit }) {
  const due = isDue(v),
    status = due ? "due" : v.status;
  const Icon = ["confirmed", "completed", "open"].includes(status)
    ? CheckCircle2
    : ["cancelled", "declined"].includes(status)
      ? CircleX
      : Clock3;
  return (
    <span className={"status " + status}>
      <Icon size={16} />
      {due ? "Report due" : statuses[v.status]}
    </span>
  );
}
export function Detail({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  if (!children) return null;
  return (
    <div className="detail">
      <strong>{title}</strong>
      <div className="multiline">{children}</div>
    </div>
  );
}
export function saveFile(filename: string, data: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([data], { type: "text/plain;charset=utf-8" }),
  );
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function Missing() {
  return (
    <>
      <h1>Page unavailable</h1>
      <Link to="dashboard">Back to dashboard</Link>
    </>
  );
}
