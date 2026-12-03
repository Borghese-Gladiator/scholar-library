import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { migrate, neonDb } from "../server/db";

const [email, name] = process.argv.slice(2);
const password = process.env.FOLIO_PASSWORD;
const url = process.env.DATABASE_URL;
if (!url || !email || !name || !password) {
  throw new Error("Usage: DATABASE_URL=... FOLIO_PASSWORD=... npm run user:create -- <email> <name>");
}
const db = neonDb(url);
await migrate(db);
await db.query(
  `insert into users (id, email, name, pw_hash) values ($1, $2, $3, $4)
   on conflict (email) do update set name = excluded.name, pw_hash = excluded.pw_hash`,
  [randomUUID(), email.toLowerCase(), name, bcrypt.hashSync(password, 10)],
);
console.log(`User ${email} saved.`);
