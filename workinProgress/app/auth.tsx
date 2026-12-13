"use client";
import { useState } from "react";
import {
  Mail,
  Users,
  HeartHandshake,
  ClipboardList,
  Download,
  ChevronRight,
  Copy,
} from "lucide-react";
import { roles, type Role, type Member } from "@/lib/model";
import {
  useCare,
  Field,
  Names,
  Area,
  Link,
  Card,
  Form,
  Back,
  Btn,
  saveFile,
} from "./ui";

export function Login() {
  const { run, go } = useCare();
  return (
    <div className="login">
      <h1>Sign in</h1>
      <Card>
        <Form
          submit={async (b) => {
            if (await run("login", b)) go("dashboard");
          }}
        >
          <Field
            label="Email address"
            name="email"
            icon={Mail}
            type="email"
            autoComplete="email"
            placeholder="Enter your email"
          />
          <Field
            label="Password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            action={<Link to="reset">Forgot password?</Link>}
          />
          <Btn type="submit">Sign in</Btn>
        </Form>
      </Card>
      <div className="signupLine">
        Don’t have an account?{" "}
        <Link to="register">
          Create an account
          <ChevronRight size={18} />
        </Link>
      </div>
    </div>
  );
}
export function Recovery() {
  const { run, go } = useCare();
  return (
    <>
      <Back to="login">Sign in</Back>
      <h1>Reset password</h1>
      <Card>
        <p>Use the recovery code you saved when you created your account.</p>
        <Form
          submit={async (b) => {
            if (await run("reset", b)) go("recovery");
          }}
        >
          <Field
            label="Email address"
            name="email"
            type="email"
            autoComplete="email"
          />
          <Field label="Recovery code" name="code" autoComplete="off" />
          <Field
            label="New password"
            name="password"
            type="password"
            minLength={8}
            hint="At least 8 characters"
            autoComplete="new-password"
          />
          <Btn type="submit">Reset password</Btn>
        </Form>
      </Card>
    </>
  );
}
export function Code() {
  const { code, clearCode, go, notify } = useCare();
  return (
    <div className="stack narrow">
      <h1>Save your recovery code</h1>
      <Card>
        <p>
          You’ll need this code if you forget your password. Keep it somewhere
          private.
        </p>
        <code className="recovery">{code}</code>
        <div className="actions">
          <Btn
            kind="secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(code);
                notify("Code copied.");
              } catch {
                notify("Select the code to copy it.", true);
              }
            }}
          >
            <Copy />
            Copy
          </Btn>
          <Btn
            kind="secondary"
            onClick={() =>
              saveFile(
                "CareConnect-recovery.txt",
                "CareConnect recovery code\n" + code,
              )
            }
          >
            <Download />
            Download
          </Btn>
        </div>
      </Card>
      <Btn
        onClick={() => {
          clearCode();
          go("dashboard");
        }}
      >
        Continue to dashboard
      </Btn>
    </div>
  );
}
const choices = [
  { id: "family", icon: Users, info: "Request visits and read reports." },
  {
    id: "volunteer",
    icon: HeartHandshake,
    info: "Find visits and share notes with families.",
  },
  {
    id: "manager",
    icon: ClipboardList,
    info: "Review requests and coordinate volunteers.",
  },
] as const;
type Values = Record<string, string>;
export function AccountFields({
  role,
  values,
  register = false,
}: {
  role: Role;
  values?: Partial<Member>;
  register?: boolean;
}) {
  return (
    <>
      <Names value={values as Member} personal />
      <Field
        label="Email address"
        name="email"
        type="email"
        defaultValue={values?.email}
        autoComplete="email"
      />
      {register && (
        <Field
          name="password"
          type="password"
          defaultValue={(values as Values)?.password}
          autoComplete="new-password"
          label="Password"
          minLength={8}
          hint="At least 8 characters"
        />
      )}
      <div className="pair">
        <Field
          label="Phone (optional)"
          required={false}
          type="tel"
          name="phone"
          defaultValue={values?.phone}
          autoComplete="tel"
          maxLength={30}
        />
        <Field
          label="City or area (optional)"
          required={false}
          name="area"
          defaultValue={values?.area}
          autoComplete="address-level2"
        />
      </div>
      {role === "volunteer" && (
        <Area
          label="Skills and interests (optional)"
          name="skills"
          defaultValue={values?.skills}
        />
      )}
    </>
  );
}
export function Register() {
  const { run, go } = useCare();
  const [step, setStep] = useState(1),
    [role, setRole] = useState<Role | null>(null),
    [values, setValues] = useState<Values>({});
  const total = role === "family" ? 3 : 2;
  const move = (n: number) => {
    setStep(n);
    window.scrollTo(0, 0);
  };
  const finish = async (data: Values, person?: Values) => {
    if (
      await run("register", {
        ...data,
        role,
        agree: data.agree === "on",
        person,
      })
    )
      go("recovery");
  };
  return (
    <>
      <h1>Create an account</h1>
      {step > 1 && (
        <div className="stack tight">
          <p className="muted">
            Step {step} of {total} ·{" "}
            {step === 2 ? "Your details" : "Person receiving visits"}
          </p>
          <div className="steps">
            {Array.from({ length: total }, (_, i) => (
              <span className={i < step ? "on" : ""} key={i} />
            ))}
          </div>
        </div>
      )}
      {step === 1 ? (
        <>
          <fieldset className="stack small">
            <legend>Choose your role</legend>
            {choices.map(({ id, icon: Icon, info }) => (
              <label
                key={id}
                className={"option" + (role === id ? " chosen" : "")}
              >
                <Icon size={26} />
                <span>
                  <strong>{roles[id]}</strong>
                  <span className="muted">{info}</span>
                </span>
                <input
                  type="radio"
                  name="role"
                  value={id}
                  checked={role === id}
                  onChange={() => setRole(id)}
                />
              </label>
            ))}
          </fieldset>
          <Btn disabled={!role} onClick={() => move(2)}>
            Continue
          </Btn>
          <div className="signupLine">
            Already have an account? <Link to="login">Sign in</Link>
          </div>
        </>
      ) : step === 2 ? (
        <Card key="details">
          <Form
            submit={(b) => {
              setValues(b);
              if (role === "family") move(3);
              else finish(b);
            }}
            onChange={(e) => {
              const f = e.currentTarget;
              setValues(Object.fromEntries(new FormData(f)) as Values);
            }}
          >
            <h2>{roles[role!]}</h2>
            <AccountFields role={role!} values={values} register />
            {role === "volunteer" && (
              <p className="muted">
                A manager must approve your account before you can accept
                visits.
              </p>
            )}
            <label className="check">
              <input
                name="agree"
                type="checkbox"
                required
                defaultChecked={values.agree === "on"}
              />
              <span>
                I agree to the use of my data as described in the{" "}
                <Link to="privacy" target="_blank" rel="noopener">
                  privacy notice
                </Link>
                .
              </span>
            </label>
            <div className="actions">
              <Btn kind="secondary" onClick={() => move(1)}>
                Back
              </Btn>
              <Btn type="submit">
                {role === "family" ? "Continue" : "Create account"}
              </Btn>
            </div>
          </Form>
        </Card>
      ) : (
        <Card key="person">
          <Form submit={(b) => finish(values, b)}>
            <h2>Person receiving visits</h2>
            <Names />
            <Field
              label="City or area"
              name="area"
              defaultValue={values.area}
              autoComplete="off"
            />
            <Area label="Notes for volunteers (optional)" name="about" />
            <h3>Emergency contact</h3>
            <Field
              label="Full name"
              name="contact"
              autoComplete="off"
              defaultValue={[values.first, values.last].join(" ")}
            />
            <Field
              label="Phone"
              type="tel"
              name="phone"
              defaultValue={values.phone}
              maxLength={30}
              autoComplete="off"
            />
            <div className="actions">
              <Btn kind="secondary" onClick={() => move(2)}>
                Back
              </Btn>
              <Btn type="submit">Create account</Btn>
            </div>
            <Btn kind="plain" onClick={() => finish(values)}>
              Add a person later
            </Btn>
          </Form>
        </Card>
      )}
    </>
  );
}
