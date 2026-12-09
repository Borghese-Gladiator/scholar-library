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
3. Add two environment variables in the Vercel project settings: `SESSION_SECRET` (a random string of 32 or more characters) and `CRON_SECRET` (another random string).
4. Make the tables and the two accounts. Run these on your machine with the same `DATABASE_URL`:

```sh
DATABASE_URL=... npm run db:init
DATABASE_URL=... SL_PASSWORD=... npm run user:create -- you@example.com "Your Name"
DATABASE_URL=... SL_PASSWORD=... npm run user:create -- friend@example.com "Friend Name"
```

5. Deploy. The cron job in `vercel.json` removes notes 30 days after "Delete for good".

Keep secrets in Vercel environment variables. Do not commit them.
