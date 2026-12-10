# Scholar's Library

An offline-first notes app for two people. See `docs/PRD.md` for the product and `docs/design.md` for the visual design.

## Run on this machine

```sh
npm install
npm run dev
```

Open http://localhost:5173. Sign in as `me@scholar-library.local` or `other@scholar-library.local`. The password is `scholar-library-dev`. The dev database is a local folder, `.data/pg`. These accounts exist only in dev.

## Test

```sh
npm test
npx playwright test
```

## Deploy to Vercel

1. Create a Vercel project from this repo.
2. Add a Postgres database from the Vercel Marketplace (Neon). It sets `DATABASE_URL`.
3. Add these environment variables in the Vercel project settings. `.env.example` lists them all.
   - `SESSION_SECRET`: a random string of 32 or more characters.
   - `CRON_SECRET`: another random string of 16 or more characters. The Vercel cron job and the Vercel Schedule send it.
   - `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`: the key pair for Web Push. To make them, run `npx web-push generate-vapid-keys`.
   - `VAPID_SUBJECT`: a contact for the push services, for example `mailto:you@example.com`.

   - `TODOIST_TOKEN`: the Todoist API token for the Tasks > Todoist view. To get it, open Todoist > Settings > Integrations > Developer and copy the API token. The token stays on the server.

   When a VAPID variable is empty or starts with `TODO_`, the app sends no push reminders, and `GET /api/push/key` returns 503.

   The Todoist view shows the tasks of one project. Put the project ID in the `TODOIST_PROJECT_ID` constant in `server/app.ts`. When `TODOIST_TOKEN` or `TODOIST_PROJECT_ID` is empty or starts with `TODO_`, `GET /api/todoist` returns 503 and the view shows "Todoist is not set up."
4. Make the tables and the two accounts. Run these on your machine with the same `DATABASE_URL`:

```sh
DATABASE_URL=... npm run db:init
DATABASE_URL=... SL_PASSWORD=... npm run user:create -- you@example.com "Your Name"
DATABASE_URL=... SL_PASSWORD=... npm run user:create -- friend@example.com "Friend Name"
```

5. Deploy. The cron job in `vercel.json` removes notes 30 days after "Delete for good". The `remind` Schedule in `vercel.json` calls `/api/cron/remind` every 15 minutes and sends the due task reminders with Web Push.

Keep secrets in Vercel environment variables. Do not commit them.

### Reminder limits on the Vercel Hobby plan

- A Schedule runs every 15 minutes at most, with a 15-minute jitter window. When the app is closed, a reminder can come up to about 30 minutes late.
- Hobby allows 5,000 schedule runs each billing period. A run every 15 minutes uses about 3,000 each month.
- Schedules are in beta. The limits can change.
- Pro allows a run every minute. Move to Pro if 30 minutes is too late.

## Backups

Neon can restore the database to an earlier time only inside its restore window:

| Neon plan | Restore window |
| --- | --- |
| Free | 6 hours, and at most 1 GB of changes |
| Launch | Up to 7 days |
| Scale | Up to 30 days |

The default window on a paid plan is 1 day. To get a longer window, change it in the Neon project settings.

Each device keeps a full copy of the notes. To keep a backup outside the server, open Settings and click "Export all notes". The zip holds a markdown file for each note and the images. To get the notes back, click "Import notes" and select the zip. To move notes from Standard Notes, export a decrypted backup there, then select that file in "Import notes". The app has no scheduled server backup now.
