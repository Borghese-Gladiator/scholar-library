# Scholar's Library: TODO

## Setup

Values that the owner must set. `.env.example` lists each environment variable with a `TODO_` placeholder.

- [ ] `VAPID_PUBLIC_KEY`: set it in Vercel > Project Settings > Environment Variables. To get it, run `npx web-push generate-vapid-keys` and copy the public key.
- [ ] `VAPID_PRIVATE_KEY`: set it in Vercel > Project Settings > Environment Variables. Copy the private key from the same `npx web-push generate-vapid-keys` run.
- [ ] `VAPID_SUBJECT`: set it in Vercel > Project Settings > Environment Variables. Use `mailto:` and your email address, for example `mailto:you@example.com`.
- [ ] `CRON_SECRET`: make sure that the value in Vercel > Project Settings > Environment Variables has 16 or more characters, because the Vercel Schedule sends it. To make one, run `openssl rand -hex 32`.
- [ ] `TODOIST_TOKEN`: set it in Vercel > Project Settings > Environment Variables. To get it, open Todoist > Settings > Integrations > Developer and copy the API token.
- [ ] `TODOIST_PROJECT_ID`: replace `TODO_TODOIST_PROJECT_ID` in the `TODOIST_PROJECT_ID` constant in `server/app.ts`. To get it, open the project in the Todoist web app. The ID is the last part of the URL, after the last `-`.
- [ ] After the VAPID keys are set, turn on "Notifications on this device" in Settings on each phone and laptop. On iPhone and iPad, add the app to the Home Screen first. Then add a task that is due in a few minutes, close the app, and check that one reminder comes.

## Todoist project view

Show the tasks of one Todoist project in the app. The list updates in 30 seconds or less. Version 1 is read only.

### Decision: get the tasks through the API and poll

Do not use an iframe. The Todoist web app does not block frames, but an iframe has these problems:

- It shows the full Todoist app, not one project. Todoist has no embed widget for one project.
- The user must sign in inside the frame. Safari and Firefox block third-party cookies by default, so the sign-in often does not stay. Safari on iOS is the strictest case, and this app is a PWA.

Do not use webhooks in version 1. Webhooks have these problems:

- They need an OAuth app in the Todoist App Console. Webhooks do not fire for the account that made the app until that account completes the OAuth flow.
- Todoist does not guarantee delivery. Events can come late, out of order, or not at all. Todoist says to use webhooks only as notifications.
- A Vercel function cannot keep a connection open to the browser. To push a change to the browser, the app needs a hosted pub/sub service, or the browser must poll again.

A poll every 25 seconds gives almost the same result with less code. The poll is shorter than 30 seconds, because each request also takes time.

### Steps

- [x] Get a Todoist API token. Put it in a Vercel environment variable, `TODOIST_TOKEN`. Do not put it in the code. The server reads it now. See "Setup".
- [x] Put the project ID in a constant on the server.
- [x] Add `GET /api/todoist` to `server/app.ts`, after the session check.
  - The route calls `GET https://api.todoist.com/api/v1/tasks?project_id=<id>&limit=200`.
  - The response has `results` and `next_cursor`. Each page holds 200 tasks at most. To get the next page, send `next_cursor` as `cursor`. Stop when `next_cursor` is null.
  - The route returns the tasks to the browser. The token stays on the server.
- [x] Call `/api/todoist` from the sync loop in `src/lib/sync.ts`. That loop runs every 25 seconds and also when the tab becomes visible again.
- [x] Show the tasks as a read-only list in the sidebar or in a pane.
- [x] Add a unit test for the route in `tests/server.test.ts`. Use a fake `fetch`.

### Limits

- Todoist allows 1000 requests for each user in 15 minutes. A poll every 25 seconds makes 36 requests in 15 minutes for each open tab.
- The list shows only active tasks. Completed tasks are not in the response.

### Later

- [ ] To let a click close a task, call `POST /api/v1/tasks/{task_id}/close`. Todoist returns 204. A recurring task moves to its next date and does not close. To undo, call `POST /api/v1/tasks/{task_id}/reopen`.
- [ ] Add webhooks only if the 30 second delay becomes a real problem. Each webhook has an `X-Todoist-Hmac-SHA256` header. The header is a base64 HMAC-SHA256 of the request body, with the OAuth `client_secret` as the key. Use `X-Todoist-Delivery-ID` to find duplicate deliveries.

### References

- [Todoist API v1](https://developer.todoist.com/api/v1/)
- [Tasks](https://developer.todoist.com/api/v1/tasks.md)
- [Webhooks](https://developer.todoist.com/api/v1/webhooks.md)
- [Request limits](https://developer.todoist.com/api/v1/request-limits.md)

## Notes

- [x] Convert rich text to markdown on paste. See `docs/PRD.md`, section 4.
- [x] Import a Standard Notes export file. See `docs/PRD.md`, section 11.

### Markdown

The app stays markdown only. Preview already renders tables, column alignment, fenced code blocks, strikethrough, quotes, links, and task lists. These gaps remain:

- [x] Add syntax colors to Edit mode. Now Edit mode shows plain text, because `src/components/Editor.tsx` loads no highlight style.
  - Add `syntaxHighlighting(classHighlighter)`. `classHighlighter` comes from `@lezer/highlight`. Put the `tok-*` colors in `src/globals.css`.
  - Use `markdown({ base: markdownLanguage })`. Then the editor parses GitHub tables, strikethrough, and task lists.
  - `@codemirror/language` and `@lezer/highlight` are in `node_modules` only as dependencies of other packages. Add them to `package.json`.
- [x] Add colors to code blocks.
  - Edit mode: pass `codeLanguages` from `@codemirror/language-data` to `markdown()`. It loads each language only when a note uses it.
  - Preview: color each `pre > code.language-*` with `highlightCode` and `classHighlighter` from `@lezer/highlight`. Use the same language parsers as Edit mode. Do not add a second highlighter, such as highlight.js.
  - Do the Preview step after the render, in the effect that loads images in `src/components/Preview.tsx`.
- [x] Fix footnotes. Now `[^1]` with `[^1]: text` renders as a broken link to `text`. Add `markdown-it-footnote` in `src/lib/markdown.ts`.
- [x] Let a wide table scroll by itself on a phone. Now the full Preview scrolls to the side. Set `.sl-prose table` in `src/globals.css` to `display: block; overflow-x: auto`.
- [x] Bind Tab and Shift+Tab to indent and outdent list items in Edit mode. Subtasks need this. Make sure that a keyboard user can still move focus out of the editor.
- [x] Add a unit test that renders a table, a code block, a footnote, and a nested task list.

Not planned until a note needs it: math, Mermaid diagrams, and callouts (`> [!NOTE]`).

### History

- [x] Show title changes in History. Now `store.history` in `src/lib/store.ts` reads only the `body` text. The title edits are already in the same `doc` rows of the log.
  - Keep `{ at, title, body }` in each snapshot.
  - Show the title above the body in `HistoryDialog` in `src/components/Dialogs.tsx`.
  - Make Restore set the title and the body.
- [x] Move the snapshot loop into a pure function in `shared/`. Test it with an edit that changes only the title.

### Search

- [x] Let one search cover Notes, Archived, and Trash.
  - Add a scope menu next to the search box in `src/components/NoteList.tsx`. Use a `DropdownMenuRadioGroup`, as the sort menu does.
  - The options are "This view" (the default), "Notes and Archived", and "Notes, Archived, and Trash". "Shared with me" stays separate.
  - Pass the scope to `store.select` in `src/lib/store.ts`. Use it only when the query is not empty.
  - Show an "Archived" or "Trash" tag on each result that is not in the current view.
  - Keep the scope in the device settings. It does not sync.
- [x] Add a Playwright test: archive a note, search with "Notes and Archived", and open the result.

### Export and backup

- [x] Add "Export all notes" to Settings and to the command palette. It downloads one zip file.
  - Put each note in a `.md` file in `notes/`, `archived/`, or `trash/`.
  - Start each file with front matter: `title`, `created`, `edited`, and `pinned`.
  - Put the images in `images/<hash>.<ext>`. Change each `folio://sha256-<hash>` link to that path, so that other apps can show the images.
  - Run a sync first. Then download each image that is not on this device.
  - Use `fflate` to make the zip. The browser has no zip writer. `CompressionStream` makes gzip, not zip.
  - The export holds the current text only. It does not hold History.
- [x] Import an export zip. Make each file a new note with a new ID. Do not change the notes that are already in the app. Use the same code for the Standard Notes import.
- [x] Add a unit test: export two notes and an image, import the zip, and compare the result.
- [x] Find the restore window of the Neon plan, and write it in `README.md`. Add a server backup on a schedule only if that window is too short.

### Settings sync

Decision: do not sync settings now.

The settings in `src/lib/settings.ts` are title source, list preview, list date, date shown, sort, and theme. Each one changes only how this device shows notes. None of them changes note data. A phone and a laptop can use different values with no problem.

- Title source is the only weak case. "First line of body" hides the title field, so a title from another device does not show on that device. Sync this setting only if that becomes a real problem.
- The new search scope and the task filters stay on each device.
- Reminders need the user's time zone on the server. That is server data, not a synced setting. See "Reminders and notifications".

## Accounts

- [x] Limit failed sign-ins. Now `/api/login` accepts any number of tries.
  - Add a `login_failures` table with `email` and `at`.
  - After 10 failures for one email in 15 minutes, return 429. Do this check before the bcrypt check.
  - Delete the rows for that email after a good sign-in.
- [x] Let a user sign out all devices. Now the session JWT (JSON Web Token) lasts one year, and sign-out only clears the cookie on one device.
  - Add `token_version` to `users`, and put it in the JWT.
  - In `sessionUser` in `server/app.ts`, reject a token with an old version.
  - Add a "Sign out all devices" action. It adds 1 to `token_version`.
  - The notes on a signed-out device stay in its IndexedDB. The device cannot sync, but this does not erase it.
- [x] Let a user change the password in Settings. Ask for the current password first. Add 1 to `token_version` after the change.
- [x] Add tests in `tests/server.test.ts` for the sign-in limit, the old token, and the password change.

Later, only if needed:

- A list of devices with the last sync time. This needs a `sessions` table.
- Two-factor sign-in with TOTP (time-based one-time password).

To reset a lost password, run `npm run user:create` with the same email. The script writes a new hash for an email that is already in the table.

## Tasks

Scope: due dates, times, reminders, notifications, tasks that repeat, priorities, labels, filters, and calendar views. Do not copy the other parts of Todoist.

### Decision: a task is a checkbox line in a note

A task is a `- [ ]` line in a note. The due date, the repeat rule, the priority, and the labels are plain text on that line. Because of this:

- The task text syncs and merges with the CRDT, as all note text does. The sync code does not change.
- Undo, History, search, and export work for tasks with no new code.
- The note stays plain markdown. Other apps can read it.

The cost is that the app parses the note text to find tasks. For two users, this is fast.

### Syntax

`- [ ] Pay rent @2026-12-15 09:00 every month !1 #home`

| Part | Syntax | Example |
| --- | --- | --- |
| Due date | `@` and `YYYY-MM-DD` | `@2026-12-15` |
| Due time | 24-hour `HH:MM`, right after the date | `@2026-12-15 09:00` |
| Repeat | `every`, an optional number, and `day`, `week`, `month`, `year`, or `weekday`. It must come right after the date or the time. | `every 2 weeks` |
| Priority | `!1` (high), `!2`, or `!3`. No mark means normal. | `!1` |
| Label | `#` and a word that starts with a letter | `#home` |

Rules:

- A task line starts with `- [ ]`, `* [ ]`, `+ [ ]`, or `1. [ ]`. `toggleTask` in `shared/text.ts` already finds these lines.
- A repeat rule must come after a date. Then words such as "every day" in the task name do not become a rule.
- Only tasks in the Notes view count. Tasks in Archived, Trash, and "Shared with me" do not count.
- A `[x]` task is done. It gets no reminder.
- The date and the time are in the local time of the device.

Steps:

- [x] Write the parser in `shared/tasks.ts`. The browser and the server both use it.
- [x] Add unit tests for each row of the table, and for an email address that contains `@`.
- [x] Add an "Add date" button to the note toolbar. It opens a native `<input type="datetime-local">` and adds the token at the end of the current line.
- [x] In Preview, show the date, the priority, and the labels as small chips. Show an overdue date in red.

### Tasks view and filters

- [x] Add a Tasks group to the sidebar with a Today view. Today shows the tasks that are overdue or due today.
- [x] Add the Upcoming and Calendar views to the Tasks group.
- [x] Build the task list in `src/lib/tasks.ts` from `store.own`. Parse a note again only when its text changes. Clear the cache in `touch()` in `src/lib/store.ts`, as `Entry.hay` does.
- [x] Sort the tasks by date, then by priority, then by time.
- [x] Add filters above the list: priority, label, and open or done. The filters combine with AND. Keep them on the device.
- [x] A click on a task opens its note in Edit mode, with the cursor on that line.
- [x] A tick in the Tasks view changes the line text. Use the same code as a tick in Preview.

Later, only if needed: saved filters, and a filter query language.

### Tasks that repeat

- [x] When the user ticks a task that has a repeat rule, do not set `[x]`. Move the date to the next date after today, and keep `[ ]`.
- [x] Step from the due date, not from today. Then a task that is due each Monday stays on Monday.
- [x] For `every month` on the 29th, 30th, or 31st, use the last day of a shorter month. After a short month, the day can stay earlier. Accept this limit.
- [x] Put this code in `shared/text.ts`, next to `toggleTask`. Preview and the Tasks view both use it.
- [x] Add unit tests: every day, every week, every 2 weeks, every month on the 31st, every year on 29 February, and every weekday from a Friday.
- [x] Show the next dates of a repeat task in the Calendar view. Calculate them for the month on the screen. Do not store them.

### Reminders and notifications

A task with a due time gets a reminder at that time. A task with only a date gets no reminder.

When the app is open:

- [x] Set a timer for the next reminder. At that time, call `registration.showNotification`. This reminder comes at the exact time.
- [x] Give the local notification and the push notification the same `tag`: the note ID and the due time. Then the second notification replaces the first, and the user sees only one.

When the app is closed, use Web Push:

- [ ] Make a pair of VAPID (Voluntary Application Server Identification) keys. Put `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` in Vercel environment variables. Do not put them in the code. The server reads them now. See "Setup".
- [x] Add a "Notifications on this device" switch to Settings. The browser shows the permission prompt only after a click.
  - Subscribe with `pushManager.subscribe`. Send the subscription and the time zone of the device to `POST /api/push/subscribe`.
  - Call the route again on each app start, because the user can travel and the subscription can change.
  - When the user turns the switch off, delete the subscription.
  - On iOS, push works only after the user adds the app to the Home Screen, on iOS 16.4 or later. Show this hint on iOS.
- [x] Add a push handler to the service worker. `vite-plugin-pwa` makes the worker. Add `workbox.importScripts: ["push-sw.js"]` in `vite.config.ts`, and put the handler in `public/push-sw.js`. Handle `push` and `notificationclick`.
- [x] A click on a notification opens `/?note=<id>`. Make `src/App.tsx` select that note.
- [x] Keep the time zone in a `tz` column on `users`. When the time zone changes, find the reminders again for all notes of that user. Skip a user with no time zone.
- [x] Find the reminders on the server, in `postChanges` in `server/app.ts`. After the loop, do these steps one time for each note in the batch:
  - Build the note from its changes with `shared/note.ts`. Parse it with `shared/tasks.ts`.
  - Delete the unsent rows for that note in a `reminders` table. Add one row for each open task that has a due time later than now.
  - The browser does not send reminders to the server. Because of this, a device with old data cannot write an old list over a new one.
  - Known limit: the server builds the full note again on each change. If a note becomes slow, store a snapshot.
- [x] Add `/api/cron/remind`. Protect it with `CRON_SECRET`, as `/api/cron/purge` does.
  - Mark the due rows as sent and return them in one `update ... returning` statement. Then send them with the `web-push` package. If Vercel runs the route two times, no reminder goes out two times.
  - When the push service returns 404 or 410, delete that subscription.
- [x] Run `/api/cron/remind` every 15 minutes with a Vercel Schedule. On Hobby, a legacy cron job runs one time each day at most, so it is not sufficient.
- [x] Add tests in `tests/server.test.ts`: a timed task makes a row, an edit replaces the row, a tick deletes the row, and the cron sends each row one time. Use a fake sender.

Limits on the Vercel Hobby plan:

- A Schedule runs every 15 minutes at most, with a 15-minute jitter window. When the app is closed, a reminder can come up to about 30 minutes late.
- Hobby allows 5,000 schedule runs each billing period. A run every 15 minutes uses about 3,000 each month.
- Schedules are in beta. The limits can change.
- Pro allows a run every minute. Move to Pro if 30 minutes is too late.

Later, only if needed: reminders before the due time, such as `remind 30m`.

### Calendar

- [x] Upcoming: a list of the next 14 days, grouped by day. A day with no tasks does not show.
- [x] Calendar: a month grid. Build it with CSS grid and `Date`. Do not add a calendar library.
  - Each day shows its tasks. On a phone, each day shows a dot. A tap on a day shows its tasks below the grid.
  - The week starts on Monday.
  - Two arrows go to the month before and the month after. A "Today" button goes back to the current month.
- [x] Add a Playwright test: add a task with a date, then find it in Today and in Calendar.

Later, only if needed: a week view with time slots, and drag to move a task to a different date.

### References

- [Vercel Schedules limits](https://vercel.com/docs/schedules/limits)
- [Vercel cron jobs usage and pricing](https://vercel.com/docs/cron-jobs/usage-and-pricing)
