"use client";
import { useState } from "react";
import {
  Mail,
  Users,
  HeartHandshake,
  ClipboardList,
  ChevronRight,
} from "lucide-react";
import {
  genders,
  preferredAges,
  preferredGenders,
  profileFields,
  relationships,
  roles,
  type Role,
  type Member,
  type Recipient,
} from "@/lib/model";
import {
  useCare,
  Field,
  Names,
  Area,
  Select,
  Link,
  Card,
  Form,
  Btn,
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
      {role === "volunteer" ? (
        <VolunteerFields values={values} />
      ) : (
        // users.phone is NOT NULL; users has no city column, so no "City or area" here.
        // (A new manager gets their cities when another manager approves them.)
        <Field
          label="Phone"
          type="tel"
          name="phone"
          defaultValue={values?.phone}
          autoComplete="tel"
          maxLength={30}
        />
      )}
    </>
  );
}
/** Checked skill boxes are named "skill:<name>"; this turns them into a list of names. */
export const pickSkills = (b: Values) =>
  Object.keys(b)
    .filter((k) => k.startsWith("skill:"))
    .map((k) => k.slice(6));
/** Checkboxes from the skills table, named "skill:<name>" (read them with pickSkills). */
export function SkillChecks({
  legend,
  checked,
}: {
  legend: string;
  checked: (skill: string) => boolean;
}) {
  const { view } = useCare();
  return (
    <fieldset className="stack tight">
      <legend>{legend}</legend>
      {view.options.skills.map((s) => (
        <label key={s} className="check">
          <input
            type="checkbox"
            name={"skill:" + s}
            defaultChecked={checked(s)}
          />
          <span>{s}</span>
        </label>
      ))}
    </fieldset>
  );
}
/**
 * The person with dementia, saved in PostgreSQL (care_recipients and the relationship in
 * care_recipient_relatives). Used in sign-up step 3 and in Add/Edit profile.
 */
export function PersonFields({
  values,
  contact,
}: {
  values?: Partial<Recipient> & Values;
  /** Default emergency contact (the relative) for a new person */
  contact?: { name: string; phone: string };
}) {
  const { view } = useCare();
  const fields = Object.entries(profileFields) as [
    keyof typeof profileFields,
    string,
  ][];
  const text = (name: string) => (values as Values | undefined)?.[name];
  return (
    <>
      <Card>
        <Names value={values as Recipient} />
        <div className="pair">
          <Field
            label="Birth year"
            type="number"
            name="birthYear"
            min={1900}
            max={new Date().getFullYear()}
            defaultValue={values?.birthYear ?? text("birthYear")}
            autoComplete="off"
          />
          <Select
            label="City"
            name="city"
            defaultValue={values?.city ?? text("city") ?? ""}
          >
            <option value="" disabled>
              Choose a city
            </option>
            {view.options.cities.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </div>
        <Select
          label="You are his or her"
          name="relationship"
          defaultValue={values?.relationship ?? text("relationship") ?? ""}
        >
          <option value="" disabled>
            Choose
          </option>
          {Object.entries(relationships).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
      </Card>
      <Card>
        <h2>Emergency contact</h2>
        <Field
          label="Full name"
          name="contact"
          autoComplete="off"
          defaultValue={values?.contact || contact?.name}
        />
        <Field
          label="Phone"
          type="tel"
          name="phone"
          maxLength={30}
          autoComplete="off"
          defaultValue={values?.phone || contact?.phone}
        />
      </Card>
      <Card>
        <h2>Visit notes</h2>
        <p className="muted">
          Optional. Managers and assigned volunteers can read these notes.
        </p>
        {fields.map(([name, label]) => (
          <Area
            key={name}
            name={name}
            label={label}
            defaultValue={values?.[name]}
          />
        ))}
      </Card>
      <Card>
        <h2>Preferred volunteer</h2>
        <div className="pair">
          <Select
            label="Gender"
            name="preferredGender"
            defaultValue={values?.preferredGender ?? "any"}
          >
            {Object.entries(preferredGenders).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>
          <Select
            label="Age group"
            name="preferredAge"
            defaultValue={values?.preferredAge ?? "any"}
          >
            {Object.entries(preferredAges).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>
        </div>
      </Card>
    </>
  );
}
/**
 * Volunteer details, saved in PostgreSQL: users.phone, volunteers (city_id, gender, birth_year,
 * interests, motivation) and volunteer_skills. Cities and skills come from their tables.
 */
function VolunteerFields({ values }: { values?: Partial<Member> }) {
  const { view } = useCare();
  const saved = values as Values | undefined;
  return (
    <>
      <div className="pair">
        <Field
          label="Phone"
          type="tel"
          name="phone"
          defaultValue={values?.phone}
          autoComplete="tel"
          maxLength={30}
        />
        <Select label="City" name="city" defaultValue={values?.city ?? ""}>
          <option value="" disabled>
            Choose a city
          </option>
          {view.options.cities.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
      </div>
      <div className="pair">
        <Select label="Gender" name="gender" defaultValue={values?.gender ?? ""}>
          <option value="" disabled>
            Choose
          </option>
          {Object.entries(genders).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
        <Field
          label="Birth year"
          type="number"
          name="birthYear"
          min={1900}
          max={new Date().getFullYear()}
          defaultValue={values?.birthYear}
          autoComplete="bday-year"
        />
      </div>
      <SkillChecks
        legend="Skills (optional)"
        checked={(s) =>
          saved?.["skill:" + s] === "on" || !!values?.skillList?.includes(s)
        }
      />
      <Area
        label="Interests (optional)"
        name="interests"
        placeholder="Hobbies and topics you like to talk about"
        defaultValue={values?.interests}
      />
      <Area
        label="Why do you want to help? (optional)"
        name="motivation"
        defaultValue={values?.motivation}
      />
    </>
  );
}
export function Register() {
  const { run, go } = useCare();
  const [step, setStep] = useState(1),
    [role, setRole] = useState<Role | null>(null),
    [values, setValues] = useState<Values>({});
  // Before a role is chosen the bar shows 3 steps (the family path is the longest).
  const total = role === "volunteer" || role === "manager" ? 2 : 3;
  const move = (n: number) => {
    setStep(n);
    window.scrollTo(0, 0);
  };
  const finish = async (data: Values, person?: Values) => {
    const result = await run("register", {
      ...data,
      skills: pickSkills(data),
      role,
      agree: data.agree === "on",
      person,
    });
    // Volunteers and managers wait for approval: the server answers with target "thanks".
    if (result) go(result.target === "thanks" ? "thanks" : "dashboard");
  };
  return (
    <>
      <h1>Create an account</h1>
      <div className="stack tight">
        <p className="muted">
          Step {step} of {total} ·{" "}
          {["Choose your role", "Your details", "Person receiving visits"][step - 1]}
        </p>
        <div className="steps">
          {Array.from({ length: total }, (_, i) => (
            <span className={i < step ? "on" : ""} key={i} />
          ))}
        </div>
      </div>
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
            {role === "manager" && (
              <p className="muted">
                Another manager must approve your account and choose your
                cities.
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
        <Form key="person" submit={(b) => finish(values, b)}>
          <h2>Person receiving visits</h2>
          <PersonFields
            contact={{
              name: [values.first, values.last].join(" "),
              phone: values.phone,
            }}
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
      )}
    </>
  );
}

/** After a volunteer or manager signs up: no session until a manager approves the account. */
export function Thanks() {
  return (
    <div className="stack narrow">
      <h1>Thank you, a manager will check your account</h1>
      <Card>
        <p>
          We have saved your details. A manager checks every new volunteer and
          manager account. You can sign in as soon as your account is approved.
        </p>
        <div className="actions">
          <Link to="welcome" kind="btn secondary">
            Back to the start page
          </Link>
          <Link to="login" kind="btn">
            Log in
          </Link>
        </div>
      </Card>
    </div>
  );
}
