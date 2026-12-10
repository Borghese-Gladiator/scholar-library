import { describe, expect, it } from "vitest";
import { purgeSweep } from "../server/app";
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
