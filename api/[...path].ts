import { handle } from "../server/app";
import { neonDb } from "../server/db";

const run = (req: Request) =>
  handle(req, {
    db: neonDb(process.env.DATABASE_URL!),
    secret: process.env.SESSION_SECRET!,
    cronSecret: process.env.CRON_SECRET,
    secure: true,
  });

export const GET = run;
export const POST = run;
export const PUT = run;
