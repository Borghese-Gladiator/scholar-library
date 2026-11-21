import bcrypt from "bcryptjs";
import * as Y from "yjs";
import { migrate } from "../server/db";
import { handle, type Ctx } from "../server/app";
import { pgliteDb } from "../server/pglite";
import { Hlc } from "../shared/hlc";
import { applyChange, flagPayload, newNote, viewOf, type NoteState } from "../shared/note";
import { applyTextDiff, toB64 } from "../shared/text";
import type { Change, FlagName } from "../shared/types";

export async function makeServer(now?: () => Date) {
  const db = pgliteDb();
  await migrate(db);
  const hash = bcrypt.hashSync("pw", 4);
  for (const [id, email, name] of [["a", "a@x.io", "Ann"], ["b", "b@x.io", "Bob"]])
    await db.query("insert into users (id, email, name, pw_hash) values ($1,$2,$3,$4)", [id, email, name, hash]);
  const ctx: Ctx = { db, secret: "test-secret-test-secret-test-secret", cronSecret: "cron", now };
  const call = (path: string, init: RequestInit = {}) => handle(new Request("http://x" + path, init), ctx);
  const loginAs = async (email: string) => {
    const r = await call("/api/login", { method: "POST", body: JSON.stringify({ email, password: "pw" }) });
    return (r.headers.get("set-cookie") ?? "").split(";")[0];
  };
  const api = (cookie: string) => ({
    post: (changes: Change[]) =>
      call("/api/changes", { method: "POST", headers: { cookie }, body: JSON.stringify({ changes }) }).then((r) => r.json()),
    pull: (after = 0) => call(`/api/changes?after=${after}`, { headers: { cookie } }).then((r) => r.json()),
    shared: () => call("/api/shared", { headers: { cookie } }).then((r) => r.json()),
    raw: (path: string, init: RequestInit = {}) => call(path, { ...init, headers: { cookie, ...(init.headers ?? {}) } }),
  });
  return { db, call, ctx, loginAs, api };
}

let n = 0;
export class Device {
  hlc: Hlc;
  doc = new Y.Doc();
  out: Change[] = [];
  constructor(
    public name: string,
    public noteId: string,
    public owner = "a",
  ) {
    this.hlc = new Hlc(name);
    this.doc.on("update", (u: Uint8Array, origin: unknown) => {
      if (origin === "remote") return;
      this.out.push(this.make("doc", toB64(u)));
    });
  }
  make(kind: Change["kind"], payload: string, at?: number): Change {
    return { id: `${this.name}-${n++}`, noteId: this.noteId, kind, payload, deviceId: this.name, hlc: this.hlc.next(at) };
  }
  setBody(s: string) {
    applyTextDiff(this.doc.getText("body"), s);
  }
  setTitle(s: string) {
    applyTextDiff(this.doc.getText("title"), s);
  }
  flag(f: FlagName, v: boolean, at?: number) {
    this.out.push(this.make("flag", flagPayload(f, v), at));
  }
  take() {
    const o = this.out;
    this.out = [];
    return o;
  }
  receive(cs: Change[]) {
    for (const c of cs) {
      this.hlc.observe(c.hlc);
      if (c.kind === "doc") Y.applyUpdate(this.doc, Uint8Array.from(atob(c.payload), (ch) => ch.charCodeAt(0)), "remote");
    }
  }
}

export function build(id: string, changes: Change[], owner = "a", me = "a") {
  const s: NoteState = newNote(id, owner);
  for (const c of changes) applyChange(s, { ...c, ownerId: owner });
  return viewOf(s, me);
}
