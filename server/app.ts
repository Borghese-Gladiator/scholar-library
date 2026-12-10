import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { sniffImageType } from "../shared/text";
import { FLAGS, MAX_IMAGE_BYTES, type Change } from "../shared/types";
import type { Db } from "./db";

export interface Ctx {
  db: Db;
  secret: string;
  cronSecret?: string;
  secure?: boolean;
  now?: () => Date;
}

const COOKIE = "folio_session";
const YEAR = 60 * 60 * 24 * 365;
const PURGE_DAYS = 30;
const MAX_BATCH = 200;
const MAX_PAYLOAD = 3 * 1024 * 1024;
const HLC_RE = /^\d{13}-\d{5}-.+$/;
const DUMMY_HASH = "$2a$10$CwTycUXWue0Thq9StjUM0uJ8.4oVbPzXq1Zk0o0FQn4m7pD1b0u6e";
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 10;
const MIN_PASSWORD = 8;
const CLEAR_COOKIE = `${COOKIE}=; HttpOnly; Path=/; Max-Age=0`;

const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });

const fail = (status: number, error: string) => json({ error }, status);

function cookieOf(req: Request, name: string) {
  const m = (req.headers.get("cookie") ?? "").split(/;\s*/).find((c) => c.startsWith(name + "="));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : null;
}

const key = (ctx: Ctx) => new TextEncoder().encode(ctx.secret);

async function sessionUser(req: Request, ctx: Ctx) {
  const t = cookieOf(req, COOKIE);
  if (!t) return null;
  try {
    const { payload } = await jwtVerify(t, key(ctx));
    const rows = await ctx.db.query("select id, email, name, token_version from users where id = $1", [payload.sub]);
    const u = rows[0];
    if (!u || (payload.v ?? 0) !== u.token_version) return null;
    return { id: u.id as string, email: u.email as string, name: u.name as string };
  } catch {
    return null;
  }
}

async function session(u: { id: string; email: string; name: string; token_version: number }, ctx: Ctx) {
  const token = await new SignJWT({ v: u.token_version })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(u.id)
    .setExpirationTime(`${YEAR}s`)
    .sign(key(ctx));
  const cookie = `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${YEAR}${ctx.secure ? "; Secure" : ""}`;
  return json({ user: { id: u.id, email: u.email, name: u.name } }, 200, { "set-cookie": cookie });
}

function validChange(c: any): c is Change {
  if (!c || typeof c !== "object") return false;
  const short = (s: unknown) => typeof s === "string" && s.length > 0 && s.length <= 100;
  if (!short(c.id) || !short(c.noteId) || !short(c.deviceId)) return false;
  if (!["create", "doc", "flag"].includes(c.kind)) return false;
  if (typeof c.payload !== "string" || c.payload.length > MAX_PAYLOAD) return false;
  if (typeof c.hlc !== "string" || !HLC_RE.test(c.hlc)) return false;
  if (c.kind === "flag") {
    try {
      const p = JSON.parse(c.payload);
      if (!(FLAGS as readonly string[]).includes(p.f) || typeof p.v !== "boolean") return false;
    } catch {
      return false;
    }
  }
  return true;
}

async function postChanges(req: Request, ctx: Ctx, uid: string) {
  const body = await req.json().catch(() => null);
  const list = body?.changes;
  if (!Array.isArray(list) || list.length > MAX_BATCH) return fail(400, "bad batch");
  const accepted: string[] = [];
  const rejected: string[] = [];
  for (const c of list) {
    if (!validChange(c)) {
      rejected.push(String(c?.id));
      continue;
    }
    let flag: string | null = null;
    let val: boolean | null = null;
    if (c.kind === "flag") {
      const p = JSON.parse(c.payload);
      flag = p.f;
      val = p.v;
    }
    const ins = await ctx.db.query(
      `insert into changes (id, note_id, owner_id, kind, payload, device_id, hlc, flag, val)
       select $1::text, $2::text, $3::text, $4::text, $5::text, $6::text, $7::text, $8::text, $9::boolean
       where not exists (select 1 from changes where note_id = $2::text and owner_id <> $3::text)
       on conflict (id) do nothing
       returning id`,
      [c.id, c.noteId, uid, c.kind, c.payload, c.deviceId, c.hlc, flag, val],
    );
    if (ins.length) {
      accepted.push(c.id);
      continue;
    }
    const mine = await ctx.db.query("select 1 as ok from changes where id = $1 and owner_id = $2", [c.id, uid]);
    (mine.length ? accepted : rejected).push(c.id);
  }
  return json({ accepted, rejected });
}

const COLS = "seq::int as seq, id, note_id as \"noteId\", kind, payload, device_id as \"deviceId\", hlc, owner_id as \"ownerId\"";

async function getChanges(url: URL, ctx: Ctx, uid: string) {
  const after = Math.max(0, Number(url.searchParams.get("after")) || 0);
  const limit = 500;
  const rows = await ctx.db.query(
    `select ${COLS} from changes where owner_id = $1 and seq > $2 order by seq limit ${limit}`,
    [uid, after],
  );
  return json({ changes: rows, more: rows.length === limit });
}

async function getShared(ctx: Ctx, uid: string) {
  const rows = await ctx.db.query(
    `select ${COLS} from changes
     where owner_id <> $1 and note_id in (
       select note_id from (
         select distinct on (note_id) note_id, val from changes
         where flag = 'shared' and owner_id <> $1
         order by note_id, hlc desc
       ) s where val
     )
     order by seq`,
    [uid],
  );
  const owners = await ctx.db.query("select id, name from users where id <> $1", [uid]);
  return json({ changes: rows, owners: Object.fromEntries(owners.map((o: any) => [o.id, o.name])) });
}

async function putBlob(req: Request, ctx: Ctx, hash: string) {
  if (!/^[0-9a-f]{64}$/.test(hash)) return fail(400, "bad hash");
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return fail(413, "bad size");
  const type = sniffImageType(bytes);
  if (!type) return fail(415, "bad type");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex !== hash) return fail(400, "hash mismatch");
  await ctx.db.query("insert into blobs (hash, type, data) values ($1, $2, $3) on conflict (hash) do nothing", [
    hash,
    type,
    Buffer.from(bytes).toString("base64"),
  ]);
  return json({ ok: true });
}

async function getBlob(ctx: Ctx, hash: string) {
  if (!/^[0-9a-f]{64}$/.test(hash)) return fail(400, "bad hash");
  const rows = await ctx.db.query("select type, data from blobs where hash = $1", [hash]);
  if (!rows.length) return fail(404, "not found");
  return new Response(Buffer.from(rows[0].data, "base64"), {
    headers: {
      "content-type": rows[0].type,
      "x-content-type-options": "nosniff",
      "cache-control": "private, max-age=31536000, immutable",
    },
  });
}

export async function purgeSweep(db: Db, now: Date) {
  const cutoff = new Date(now.getTime() - PURGE_DAYS * 864e5).toISOString();
  const rows = await db.query(
    `delete from changes where note_id in (
       select p.note_id from (
         select distinct on (note_id) note_id, val, hlc, created_at from changes
         where flag = 'purged' order by note_id, hlc desc
       ) p
       where p.val and p.created_at < $1::timestamptz
       and not exists (select 1 from changes d where d.note_id = p.note_id and d.kind = 'doc' and d.hlc > p.hlc)
     ) returning note_id`,
    [cutoff],
  );
  return new Set(rows.map((r: any) => r.note_id)).size;
}

async function login(req: Request, ctx: Ctx) {
  const b = await req.json().catch(() => null);
  const email = String(b?.email ?? "").trim().toLowerCase();
  const password = String(b?.password ?? "");
  const now = ctx.now?.() ?? new Date();
  const since = new Date(now.getTime() - FAIL_WINDOW_MS).toISOString();
  const [{ n }] = await ctx.db.query("select count(*)::int as n from login_failures where email = $1 and at > $2", [email, since]);
  if (n >= MAX_FAILS) return fail(429, "Too many sign-in attempts. Try again in 15 minutes.");
  const rows = await ctx.db.query("select id, email, name, pw_hash, token_version from users where email = $1", [email]);
  const u = rows[0];
  const ok = await bcrypt.compare(password, u?.pw_hash ?? DUMMY_HASH);
  if (!u || !ok) {
    await ctx.db.query("insert into login_failures (email, at) values ($1, $2)", [email, now.toISOString()]);
    return fail(401, "Wrong email or password");
  }
  await ctx.db.query("delete from login_failures where email = $1", [email]);
  return session(u, ctx);
}

async function changePassword(req: Request, ctx: Ctx, uid: string) {
  const b = await req.json().catch(() => null);
  const current = String(b?.current ?? "");
  const next = String(b?.next ?? "");
  const [u] = await ctx.db.query("select pw_hash from users where id = $1", [uid]);
  if (!(await bcrypt.compare(current, u.pw_hash))) return fail(403, "Current password is wrong.");
  if (next.length < MIN_PASSWORD) return fail(400, `The new password needs ${MIN_PASSWORD} or more characters.`);
  const [r] = await ctx.db.query(
    "update users set pw_hash = $1, token_version = token_version + 1 where id = $2 returning id, email, name, token_version",
    [await bcrypt.hash(next, 10), uid],
  );
  return session(r, ctx);
}

export async function handle(req: Request, ctx: Ctx): Promise<Response> {
  try {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "");
    const m = req.method;

    if (path === "/api/login" && m === "POST") return await login(req, ctx);
    if (path === "/api/logout" && m === "POST") return json({ ok: true }, 200, { "set-cookie": CLEAR_COOKIE });

    if (path === "/api/cron/purge") {
      if (!ctx.cronSecret || req.headers.get("authorization") !== `Bearer ${ctx.cronSecret}`) return fail(401, "unauthorized");
      return json({ purged: await purgeSweep(ctx.db, ctx.now?.() ?? new Date()) });
    }

    const user = await sessionUser(req, ctx);
    if (!user) return fail(401, "unauthorized");

    if (path === "/api/me" && m === "GET") return json({ user });
    if (path === "/api/logout-all" && m === "POST") {
      await ctx.db.query("update users set token_version = token_version + 1 where id = $1", [user.id]);
      return json({ ok: true }, 200, { "set-cookie": CLEAR_COOKIE });
    }
    if (path === "/api/password" && m === "POST") return await changePassword(req, ctx, user.id);
    if (path === "/api/changes" && m === "POST") return await postChanges(req, ctx, user.id);
    if (path === "/api/changes" && m === "GET") return await getChanges(url, ctx, user.id);
    if (path === "/api/shared" && m === "GET") return await getShared(ctx, user.id);
    const b = /^\/api\/blobs\/([^/]+)$/.exec(path);
    if (b && m === "PUT") return await putBlob(req, ctx, b[1]);
    if (b && m === "GET") return await getBlob(ctx, b[1]);
    return fail(404, "not found");
  } catch (e) {
    console.error(e);
    return fail(500, "server error");
  }
}
