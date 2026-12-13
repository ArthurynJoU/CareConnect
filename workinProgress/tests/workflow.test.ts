import test from "node:test";
import assert from "node:assert/strict";
import { act, initial, identify, digest, visible } from "../lib/service";
import type { Role } from "../lib/model";

function fixture() {
  const data = initial();
  const register = async (role: Role, tag: string = role) => {
    const password = crypto.randomUUID();
    const email = tag + "@example.invalid";
    const result = await act(data, "", "register", {
      role,
      first: tag,
      last: "Test",
      email,
      password,
      agree: true,
    });
    const token = await digest(result.session!);
    return {
      email,
      password,
      code: result.code,
      id: result.account!.id,
      token,
      view: () => visible(data, identify(data, token)),
      run: (action: string, body: Record<string, unknown> = {}) =>
        act(data, token, action, body),
    };
  };
  return { data, register };
}

test("Empty workspace, sign out, sign in, reset and deletion", async () => {
  const { data, register } = fixture();
  assert.equal(visible(data).members.length, 0);
  const a = await register("family");
  assert.equal(a.view().me?.id, a.id);
  assert(!JSON.stringify(a.view()).includes("hash"));
  assert(!JSON.stringify(a.view()).includes(a.password));
  await assert.rejects(register("family"), /already registered/);
  await a.run("logout");
  assert.equal(a.view().me, null);
  await assert.rejects(
    a.run("login", { email: a.email, password: "incorrect" }),
  );
  const login = await a.run("login", { email: a.email, password: a.password });
  const replacement = crypto.randomUUID();
  const reset = await a.run("reset", {
    email: a.email,
    code: a.code,
    password: replacement,
  });
  assert.equal(identify(data, await digest(login.session!)), undefined);
  await assert.rejects(
    a.run("reset", {
      email: a.email,
      code: a.code,
      password: crypto.randomUUID(),
    }),
  );
  await act(data, await digest(reset.session!), "delete", {
    password: replacement,
  });
  assert.equal(data.accounts.length, 0);
});
test("Manager review, private profiles, suggestions, cancellation, replacement and reports", async () => {
  const { data, register } = fixture();
  const manager = await register("manager"),
    second = await register("manager", "another");
  const relative = await register("family"),
    other = await register("family", "other");
  const first = await register("volunteer"),
    next = await register("volunteer", "next");
  assert.equal(manager.view().me?.status, "approved");
  assert.equal(second.view().me?.status, "pending");
  const person = await relative.run("person", {
    first: "Recipient",
    last: "Test",
    phone: "0000000",
    contact: "Contact Test",
    area: "Area",
    about: "Private note",
  });
  const info = {
    recipient: person.target,
    area: "Area",
    title: "Music",
    start: Date.now() + 86400000,
    minutes: 60,
    address: "Private meeting point",
  };
  await assert.rejects(other.run("publish", info));
  await assert.rejects(
    relative.run("publish", { ...info, start: Date.now() - 1 }),
  );
  const { target: id } = await relative.run("publish", info);
  assert.equal(other.view().visits.length, 0);
  assert.equal(second.view().people.length, 0);
  assert.equal(first.view().visits.length, 0);
  await assert.rejects(second.run("review", { id, status: "approved" }));
  await manager.run("review", { id, status: "approved" });
  assert.equal(first.view().visits[0].address, "");
  assert.equal(first.view().people.length, 0);
  await assert.rejects(first.run("accept", { id }));
  for (const a of [first, next])
    await manager.run("approve", { id: a.id, status: "approved" });
  await manager.run("suggest", { id, offers: [first.id, next.id] });
  await next.run("decline", { id });
  assert.deepEqual(next.view().visits[0].offers, []);
  await first.run("accept", { id });
  assert.equal(first.view().visits[0].address, info.address);
  assert.equal(first.view().people[0].about, "Private note");
  await assert.rejects(next.run("accept", { id }));
  await first.run("cancel", {
    id,
    reason: "Unavailable",
    handover: "Private handover",
  });
  assert.equal(first.view().people.length, 0);
  assert.equal(first.view().visits[0].status, "cancelled");
  assert.equal(next.view().visits[0].handover, "");
  assert.equal(manager.view().visits[0].status, "replacement");
  await next.run("accept", { id });
  assert.equal(next.view().visits[0].handover, "Private handover");
  const report = {
    id,
    impression: "Positive",
    minutes: 54,
    notes: "Visit notes",
  };
  await assert.rejects(next.run("report", report));
  data.visits[0].start = Date.now() - 7200000;
  await next.run("report", report);
  assert.equal(relative.view().visits[0].report?.minutes, 54);
  assert.equal(next.view().people.length, 0);
  assert.equal(first.view().visits[0].report, undefined);
  await relative.run("feedback", { id, feedback: "Thank you" });
  assert.equal(next.view().visits[0].report?.feedback, "Thank you");
  await next.run("delete", { password: next.password });
  assert.equal(relative.view().visits[0].volunteer, "");
  assert.equal(relative.view().visits[0].report?.notes, "Visit notes");
  await relative.run("delete", { password: relative.password });
  assert.equal(manager.view().people.length, 0);
  assert.equal(data.visits.length, 0);
});
test("Guidelines, messages and organisation settings require a manager", async () => {
  const { data, register } = fixture();
  const manager = await register("manager"),
    a = await register("volunteer");
  const guide = { title: "Guideline", body: "Content" };
  await assert.rejects(a.run("guide", guide));
  await manager.run("guide", guide);
  assert.equal(a.view().guides.at(-1)?.title, guide.title);
  await manager.run("office", {
    email: manager.email,
    address: "",
    hours: "",
    phone: "",
  });
  assert.equal(visible(data).office.email, manager.email);
  await act(data, "", "contact", {
    name: "Sender Test",
    email: a.email,
    body: "Contact",
  });
  assert.equal(a.view().messages.length, 0);
  const m = manager.view().messages[0];
  await manager.run("read", { id: m.id });
  assert.equal(manager.view().messages[0].read, true);
});
