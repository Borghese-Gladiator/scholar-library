import { migrate, neonDb } from "../server/db";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL.");
await migrate(neonDb(url));
console.log("Database ready.");
