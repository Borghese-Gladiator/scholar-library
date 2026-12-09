import { PGlite } from "@electric-sql/pglite";
import type { Db } from "./db";

export function pgliteDb(dir?: string): Db {
  const pg = new PGlite(dir);
  return { query: async (t, p = []) => (await pg.query(t, p as any[])).rows as any[] };
}
