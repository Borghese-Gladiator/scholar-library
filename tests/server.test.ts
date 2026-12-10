import { describe, expect, it } from "vitest";
import { purgeSweep, type PushPayload } from "../server/app";
import { Device, makeServer } from "./helpers";

describe("server", () => {
  it("refuses a request with no session", async () => {
    const s = await makeServer();
    expect((await s.call("/api/changes")).status).toBe(401);
    expect((await s.call("/api/login", { method: "POST", body: JSON.stringify({ email: "a@x.io", password: "no" }) })).status).toBe(401);
  });

  it("stores a record sent twice one time", async () => {
    const s = await makeServer();
    const a = s.api(await s.loginAs("a@x.io"));
    const d = new Device("A", "n1");
    d.setBody("hi");
    const cs = d.take();
    expect((await a.post(cs)).accepted).toEqual(cs.map((c) => c.id));
    expect((await a.post(cs)).accepted).toEqual(cs.map((c) => c.id));
    expect((await a.pull()).changes).toHaveLength(cs.length);
  });

  it("pulls only records after the cursor", async () => {
    const s = await makeServer();
    const a = s.api(await s.loginAs("a@x.io"));
    const d = new Device("A", "n1");
    d.setBody("one");
    await a.post(d.take());
    const first = (await a.pull()).changes;
    d.setBody("one two");
    await a.post(d.take());
    const rest = (await a.pull(first.at(-1).seq)).changes;
    expect(rest).toHaveLength(1);
  });

  it("keeps a private note away from the other user", async () => {
    const s = await makeServer();
    const a = s.api(await s.loginAs("a@x.io"));
    const b = s.api(await s.loginAs("b@x.io"));
    const d = new Device("A", "n1");
    d.setBody("secret");
    await a.post(d.take());
    expect((await b.shared()).changes).toHaveLength(0);
    expect((await b.pull()).changes).toHaveLength(0);
  });

  it("shows a shared note to the other user and hides it when sharing stops", async () => {
    const s = await makeServer();
    const a = s.api(await s.loginAs("a@x.io"));
    const b = s.api(await s.loginAs("b@x.io"));
    const d = new Device("A", "n1");
    d.setBody("hello");
    d.flag("shared", true, 1_900_000_000_000);
    await a.post(d.take());
    const seen = await b.shared();
    expect(seen.changes.length).toBeGreaterThan(0);
    expect(seen.owners).toEqual({ a: "Ann" });
    d.flag("shared", false, 1_900_000_000_100);
    await a.post(d.take());
    expect((await b.shared()).changes).toHaveLength(0);
  });

  it("refuses a write from a user who does not own the note", async () => {
    const s = await makeServer();
    const a = s.api(await s.loginAs("a@x.io"));
    const b = s.api(await s.loginAs("b@x.io"));
    const da = new Device("A", "n1");
    da.setBody("mine");
    da.flag("shared", true);
    await a.post(da.take());
    const db = new Device("B", "n1", "b");
    db.setBody("hijack");
    const res = await b.post(db.take());
    expect(res.accepted).toHaveLength(0);
    expect(res.rejected.length).toBeGreaterThan(0);
    expect((await a.pull()).changes.every((c: any) => c.deviceId === "A")).toBe(true);
  });

  it("rejects a malformed record", async () => {
    const s = await makeServer();
    const a = s.api(await s.loginAs("a@x.io"));
    const res = await a.post([{ id: "x", noteId: "n", kind: "flag", payload: "{\"f\":\"admin\",\"v\":true}", deviceId: "d", hlc: "bad" } as any]);
    expect(res.rejected).toEqual(["x"]);
  });

  it("stores an image by hash and refuses a wrong type, size, or hash", async () => {
    const s = await makeServer();
    const a = s.api(await s.loginAs("a@x.io"));
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", png))].map((b) => b.toString(16).padStart(2, "0")).join("");
    expect((await a.raw(`/api/blobs/${hash}`, { method: "PUT", body: png })).status).toBe(200);
    expect((await a.raw(`/api/blobs/${hash}`, { method: "PUT", body: png })).status).toBe(200);
    const got = await a.raw(`/api/blobs/${hash}`);
    expect(got.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(png);
    expect((await a.raw(`/api/blobs/${"0".repeat(64)}`, { method: "PUT", body: png })).status).toBe(400);
    const svg = new TextEncoder().encode("<svg xmlns='x'><script>1</script></svg>");
    const svgHash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", svg))].map((b) => b.toString(16).padStart(2, "0")).join("");
    expect((await a.raw(`/api/blobs/${svgHash}`, { method: "PUT", body: svg })).status).toBe(415);
    const big = new Uint8Array(4 * 1024 * 1024 + 1);
    big.set([0x89, 0x50, 0x4e, 0x47]);
    expect((await a.raw(`/api/blobs/${hash}`, { method: "PUT", body: big })).status).toBe(413);
  });
});

describe("accounts", () => {
  const signIn = (s: Awaited<ReturnType<typeof makeServer>>, password: string, email = "a@x.io") =>
    s.call("/api/login", { method: "POST", body: JSON.stringify({ email, password }) });
  const me = (s: Awaited<ReturnType<typeof makeServer>>, cookie: string) => s.call("/api/me", { headers: { cookie } }).then((r) => r.status);
  const cookieOf = (r: Response) => (r.headers.get("set-cookie") ?? "").split(";")[0];

  it("refuses sign-in for 15 minutes after 10 failures, and a good sign-in resets the count", async () => {
    let t = Date.now();
    const s = await makeServer(() => new Date(t));
    for (let i = 0; i < 10; i++) expect((await signIn(s, "bad")).status).toBe(401);
    const locked = await signIn(s, "pw");
    expect(locked.status).toBe(429);
    expect((await locked.json()).error).toBe("Too many sign-in attempts. Try again in 15 minutes.");
    expect((await signIn(s, "pw", "b@x.io")).status).toBe(200);
    t += 15 * 60 * 1000;
    expect((await signIn(s, "pw")).status).toBe(200);
    for (let i = 0; i < 9; i++) expect((await signIn(s, "bad")).status).toBe(401);
    expect((await signIn(s, "pw")).status).toBe(200);
  });

  it("counts failures for an unknown email", async () => {
    const s = await makeServer();
    for (let i = 0; i < 10; i++) expect((await signIn(s, "bad", "nobody@x.io")).status).toBe(401);
    expect((await signIn(s, "bad", "nobody@x.io")).status).toBe(429);
  });

  it("signs out every session with logout-all", async () => {
    const s = await makeServer();
    const one = await s.loginAs("a@x.io");
    const two = await s.loginAs("a@x.io");
    const bob = await s.loginAs("b@x.io");
    const out = await s.call("/api/logout-all", { method: "POST", headers: { cookie: one } });
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(await me(s, one)).toBe(401);
    expect(await me(s, two)).toBe(401);
    expect(await me(s, bob)).toBe(200);
    expect(await me(s, await s.loginAs("a@x.io"))).toBe(200);
  });

  it("changes the password only with the current password, and ends the other sessions", async () => {
    const s = await makeServer();
    const old = await s.loginAs("a@x.io");
    const change = (current: string, next: string) =>
      s.call("/api/password", { method: "POST", headers: { cookie: old }, body: JSON.stringify({ current, next }) });
    const wrong = await change("bad", "new-password");
    expect(wrong.status).toBe(403);
    expect((await wrong.json()).error).toBe("Current password is wrong.");
    expect((await change("pw", "short")).status).toBe(400);
    expect((await signIn(s, "pw")).status).toBe(200);
    const ok = await change("pw", "new-password");
    expect(ok.status).toBe(200);
    expect(await me(s, cookieOf(ok))).toBe(200);
    expect(await me(s, old)).toBe(401);
    expect((await signIn(s, "pw")).status).toBe(401);
    expect((await signIn(s, "new-password")).status).toBe(200);
  });
});

describe("purge", () => {
  it("removes a note 30 days after purge, unless a newer edit exists", async () => {
    const s = await makeServer();
    const a = s.api(await s.loginAs("a@x.io"));
    const gone = new Device("A", "gone");
    gone.setBody("bye");
    gone.flag("purged", true, 1_900_000_000_000);
    const kept = new Device("A", "kept");
    kept.flag("purged", true, 1_900_000_000_000);
    kept.hlc.wall = 1_900_000_000_100;
    kept.setBody("late edit");
    await a.post([...gone.take(), ...kept.take()]);
    const day = 864e5;
    expect(await purgeSweep(s.db, new Date(Date.now() + 29 * day))).toBe(0);
    expect(await purgeSweep(s.db, new Date(Date.now() + 31 * day))).toBe(1);
    const left = (await a.pull()).changes.map((c: any) => c.noteId);
    expect(new Set(left)).toEqual(new Set(["kept"]));
  });

  it("needs the cron secret", async () => {
    const s = await makeServer();
    expect((await s.call("/api/cron/purge")).status).toBe(401);
    expect((await s.call("/api/cron/purge", { headers: { authorization: "Bearer cron" } })).status).toBe(200);
  });
});

describe("reminders", () => {
  const setup = async () => {
    let t = Date.parse("2026-12-01T00:00:00Z");
    const s = await makeServer(() => new Date(t));
    const a = s.api(await s.loginAs("a@x.io"));
    const subscribe = (tz: string, n = 1) =>
      a.raw("/api/push/subscribe", {
        method: "POST",
        body: JSON.stringify({ subscription: { endpoint: `https://push.example/${n}`, keys: { p256dh: "p", auth: "k" } }, tz }),
      });
    const unsent = async (note = "n1") =>
      (await s.db.query("select due_at, tag from reminders where note_id = $1 and sent_at is null", [note])).map((r: any) => ({
        due: new Date(r.due_at).toISOString(),
        tag: r.tag,
      }));
    const cron = () => s.call("/api/cron/remind", { headers: { authorization: "Bearer cron" } });
    return { s, a, subscribe, unsent, cron, at: (iso: string) => void (t = Date.parse(iso)) };
  };

  it("makes a row for a timed task, replaces it on an edit, and deletes it on a tick", async () => {
    const { a, subscribe, unsent } = await setup();
    expect((await subscribe("America/New_York")).status).toBe(200);
    const d = new Device("A", "n1");
    d.setBody("Rent\n- [ ] Pay rent @2026-12-15 09:00\n- [ ] Call bank @2026-12-15\n- [ ] Old @2026-11-30 09:00");
    await a.post(d.take());
    expect(await unsent()).toEqual([{ due: "2026-12-15T14:00:00.000Z", tag: "n1@2026-12-15 09:00" }]);
    d.setBody("Rent\n- [ ] Pay rent @2026-12-15 10:00");
    await a.post(d.take());
    expect(await unsent()).toEqual([{ due: "2026-12-15T15:00:00.000Z", tag: "n1@2026-12-15 10:00" }]);
    d.setBody("Rent\n- [x] Pay rent @2026-12-15 10:00");
    await a.post(d.take());
    expect(await unsent()).toEqual([]);
  });

  it("makes no row for an archived note or a user with no tz", async () => {
    const { s, a, subscribe, unsent } = await setup();
    const d = new Device("A", "n1");
    d.setBody("- [ ] Pay rent @2026-12-15 09:00");
    await a.post(d.take());
    expect(await unsent()).toEqual([]);
    await subscribe("America/New_York");
    expect(await unsent()).toHaveLength(1);
    const arch = new Device("A", "n2");
    arch.setBody("- [ ] Pay rent @2026-12-15 09:00");
    arch.flag("archived", true);
    await a.post(arch.take());
    expect(await unsent("n2")).toEqual([]);
    expect((await subscribe("Mars/Base")).status).toBe(400);
    const bad = await a.raw("/api/push/subscribe", {
      method: "POST",
      body: JSON.stringify({ subscription: { endpoint: "http://push.example/1", keys: { p256dh: "p", auth: "k" } }, tz: "UTC" }),
    });
    expect(bad.status).toBe(400);
    expect((await s.db.query("select count(*)::int as n from push_subscriptions"))[0].n).toBe(1);
  });

  it("finds the reminders again when the tz changes", async () => {
    const { a, subscribe, unsent } = await setup();
    await subscribe("America/New_York");
    const d = new Device("A", "n1");
    d.setBody("- [ ] Pay rent @2026-12-15 09:00");
    await a.post(d.take());
    await subscribe("Europe/London");
    expect(await unsent()).toEqual([{ due: "2026-12-15T09:00:00.000Z", tag: "n1@2026-12-15 09:00" }]);
  });

  it("sends each due row one time to each subscription and drops a gone subscription", async () => {
    const { s, a, subscribe, cron, at } = await setup();
    await subscribe("America/New_York", 1);
    await subscribe("America/New_York", 2);
    await subscribe("America/New_York", 3);
    const d = new Device("A", "n1");
    d.setTitle("Bills");
    d.setBody("- [ ] Pay rent @2026-12-15 09:00");
    await a.post(d.take());
    const sent: [string, PushPayload][] = [];
    s.ctx.sendPush = async (sub, p) => {
      sent.push([sub.endpoint, p]);
      return sub.endpoint.endsWith("/2") ? 410 : 201;
    };
    expect((await s.call("/api/cron/remind")).status).toBe(401);
    expect((await (await cron()).json()).sent).toBe(0);
    at("2026-12-15T14:05:00Z");
    expect((await (await cron()).json()).sent).toBe(2);
    expect(sent.map(([e]) => e).sort()).toEqual(["https://push.example/1", "https://push.example/2", "https://push.example/3"]);
    expect(sent[0][1]).toEqual({ title: "Bills", body: "Pay rent", tag: "n1@2026-12-15 09:00", noteId: "n1" });
    expect((await (await cron()).json()).sent).toBe(0);
    expect(sent).toHaveLength(3);
    const left = await s.db.query("select endpoint from push_subscriptions order by endpoint");
    expect(left.map((r: any) => r.endpoint)).toEqual(["https://push.example/1", "https://push.example/3"]);
  });

  it("returns the push key only when it is set", async () => {
    const { s, a } = await setup();
    const key = () => a.raw("/api/push/key");
    expect((await key()).status).toBe(503);
    s.ctx.vapidPublicKey = "TODO_VAPID_PUBLIC_KEY";
    expect(await (await key()).json()).toEqual({ error: "Push is not set up." });
    s.ctx.vapidPublicKey = "BKey";
    expect(await (await key()).json()).toEqual({ key: "BKey" });
  });
});

describe("todoist", () => {
  const task = (id: string) => ({ id, content: `Task ${id}`, description: "", priority: 1, due: { date: "2026-12-15" }, labels: ["home"], child_order: 1 });

  it("reads every page with the token on the server", async () => {
    const s = await makeServer();
    const a = s.api(await s.loginAs("a@x.io"));
    const calls: { url: string; auth: string | null }[] = [];
    const pages = [
      { results: [task("1"), task("2")], next_cursor: "c2" },
      { results: [task("3")], next_cursor: null },
    ];
    s.ctx.todoistToken = "tok-secret";
    s.ctx.todoistProjectId = "proj-9";
    s.ctx.fetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), auth: new Headers(init?.headers).get("authorization") });
      return Response.json(pages[calls.length - 1]);
    }) as typeof fetch;
    const r = await a.raw("/api/todoist");
    const text = await r.text();
    expect(r.status).toBe(200);
    expect(JSON.parse(text).tasks.map((t: any) => t.id)).toEqual(["1", "2", "3"]);
    expect(JSON.parse(text).tasks[0]).toEqual({ id: "1", content: "Task 1", description: "", priority: 1, due: { date: "2026-12-15" }, labels: ["home"] });
    expect(text).not.toContain("tok-secret");
    expect(calls.map((c) => c.auth)).toEqual(["Bearer tok-secret", "Bearer tok-secret"]);
    const q = calls.map((c) => new URL(c.url).searchParams);
    expect(q.map((p) => [p.get("project_id"), p.get("limit"), p.get("cursor")])).toEqual([
      ["proj-9", "200", null],
      ["proj-9", "200", "c2"],
    ]);
  });

  it.each([
    ["", "proj-9"],
    ["TODO_TODOIST_TOKEN", "proj-9"],
    ["tok", ""],
    ["tok", "TODO_TODOIST_PROJECT_ID"],
  ])("returns 503 for token %j and project %j", async (token, project) => {
    const s = await makeServer();
    const a = s.api(await s.loginAs("a@x.io"));
    s.ctx.todoistToken = token;
    s.ctx.todoistProjectId = project;
    s.ctx.fetch = (async () => Response.json({ results: [], next_cursor: null })) as typeof fetch;
    const r = await a.raw("/api/todoist");
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "Todoist is not set up." });
  });

  it("returns 401 with no session and 502 when Todoist fails", async () => {
    const s = await makeServer();
    const a = s.api(await s.loginAs("a@x.io"));
    s.ctx.todoistToken = "tok";
    s.ctx.todoistProjectId = "proj-9";
    s.ctx.fetch = (async () => new Response("down", { status: 500 })) as typeof fetch;
    expect((await s.call("/api/todoist")).status).toBe(401);
    expect((await a.raw("/api/todoist")).status).toBe(502);
  });
});
