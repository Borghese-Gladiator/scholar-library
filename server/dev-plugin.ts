import bcrypt from "bcryptjs";
import type { Connect, Plugin } from "vite";
import { migrate } from "./db";
import { handle, type Ctx } from "./app";

const DEV_USERS = [
  { id: "u-me", email: "me@scholar-library.local", name: "Me" },
  { id: "u-other", email: "other@scholar-library.local", name: "Other" },
];

export function libraryApi(): Plugin {
  let ctx: Promise<Ctx> | null = null;

  const init = async (): Promise<Ctx> => {
    const { pgliteDb } = await import("./pglite");
    const db = pgliteDb(process.env.SL_DATA_DIR ?? ".data/pg");
    await migrate(db);
    const hash = bcrypt.hashSync("scholar-library-dev", 8);
    for (const u of DEV_USERS)
      await db.query("insert into users (id, email, name, pw_hash) values ($1, $2, $3, $4) on conflict do nothing", [
        u.id,
        u.email,
        u.name,
        hash,
      ]);
    const { default: webpush } = await import("web-push");
    const vapidPublicKey = webpush.generateVAPIDKeys().publicKey;
    return { db, secret: "dev-only-secret-not-for-production", cronSecret: "dev", vapidPublicKey };
  };

  const middleware: Connect.NextHandleFunction = async (nodeReq, nodeRes, next) => {
    if (!nodeReq.url?.startsWith("/api/")) return next();
    ctx ??= init();
    const chunks: Buffer[] = [];
    for await (const c of nodeReq) chunks.push(c as Buffer);
    const headers = new Headers();
    for (const [k, v] of Object.entries(nodeReq.headers)) if (v) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
    const get = ["GET", "HEAD"].includes(nodeReq.method ?? "GET");
    const req = new Request(`http://localhost${nodeReq.url}`, {
      method: nodeReq.method,
      headers,
      body: get ? undefined : Buffer.concat(chunks),
    });
    const res = await handle(req, await ctx);
    nodeRes.statusCode = res.status;
    res.headers.forEach((v, k) => {
      if (k !== "set-cookie") nodeRes.setHeader(k, v);
    });
    const cookies = res.headers.getSetCookie();
    if (cookies.length) nodeRes.setHeader("set-cookie", cookies);
    nodeRes.end(Buffer.from(await res.arrayBuffer()));
  };

  return {
    name: "scholar-library-api",
    apply: "serve",
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  };
}
