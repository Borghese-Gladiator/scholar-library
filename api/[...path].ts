import webpush from "web-push";
import { handle, pushReady, type Ctx } from "../server/app";
import { neonDb } from "../server/db";

const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env;
const vapid = pushReady(publicKey) && pushReady(privateKey) && pushReady(subject) ? { publicKey: publicKey!, privateKey: privateKey!, subject: subject! } : null;

const sendPush: Ctx["sendPush"] = (sub, payload) =>
  webpush.sendNotification(sub, JSON.stringify(payload), { vapidDetails: vapid!, TTL: 3600 }).then((r) => r.statusCode);

const run = (req: Request) =>
  handle(req, {
    db: neonDb(process.env.DATABASE_URL!),
    secret: process.env.SESSION_SECRET!,
    cronSecret: process.env.CRON_SECRET,
    secure: true,
    vapidPublicKey: vapid?.publicKey,
    sendPush: vapid ? sendPush : undefined,
  });

export const GET = run;
export const POST = run;
export const PUT = run;
