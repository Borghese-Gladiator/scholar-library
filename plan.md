# Plan: Scholar's Library

## Brief

Build an offline-first notes PWA. `PRD.md` has the product rules. This plan has the design. The sync design comes first, because it is the main risk.

## Stack

| Part | Choice | Reason |
| --- | --- | --- |
| Client | React, TypeScript, Vite, PWA | One code base for desktop and phone. |
| Editor | CodeMirror 6 (markdown mode) | Plain text source. Good paste, undo, and mobile support. |
| Text sync | Yjs, with `y-codemirror.next` | A CRDT. Concurrent edits always merge. No character is lost. |
| Local store | IndexedDB through Dexie | Works offline. Stores the change log and the image blobs. |
| Markdown preview | `markdown-it` and `DOMPurify` | Safe render. Raw HTML in a note is not run. |
| Server | Vercel Functions (TypeScript) | Your choice. Four small endpoints. No server to run. |
| Server database | Postgres from the Vercel Marketplace (Neon) | Vercel has no writable disk, so SQLite does not work. Scale is not a goal. The free tier is enough. |
| Image storage | Postgres `bytea`, keyed by hash | One service less. Vercel Functions cap a body at 4.5 MB, so the image limit is 4 MB. |
| Local test database | PGlite (Postgres in WebAssembly) | Tests and local run need no Docker. |
| Auth | Two fixed accounts, email and password, cookie session | Only two users. No sign up page. |
| Tests | Vitest and Playwright | Unit tests and browser tests. |

## 1. Data model

One note is one record with these parts.

| Part | Type | Merge rule |
| --- | --- | --- |
| `id` | UUID made by the client | Never changes. |
| `title` | Yjs text | CRDT merge. |
| `body` | Yjs text (markdown source) | CRDT merge. |
| `pinned` | boolean | Latest change wins. |
| `archived` | boolean | Latest change wins. |
| `trashed` | boolean | Latest change wins, with the rule in section 2. |
| `purged` | boolean | See section 2. |
| `ownerId` | user id | Never changes. Only the owner writes to the note. |
| `shared` | boolean | Latest change wins. Default: off (private). |

`title` and `body` live in one Yjs document for each note. The flags live outside the document. Each flag change has a hybrid logical clock (HLC). An HLC orders changes even when device clocks differ.

## 1b. Two users and sharing

There are two users. Each user owns their notes. Each note is private by default.

- The owner turns on "Share" for a note. The other user then sees the note in a new view, "Shared with me".
- The shared note is read only for the other user. The server refuses a write from a user who is not the owner.
- Live view: the other user sees edits at the next sync. The note shows "Updated 5 min ago".
- The owner turns Share off. The note leaves the other user's view at the next sync.
- The other user keeps no copy. A "Duplicate to my notes" action makes a new private note from a shared note.
- Pin, archive, and trash on a shared note belong to the owner. The other user can hide it from their view for themselves only. This hide is a device setting. It does not sync.

Why read only: with one writer for each note, two users never conflict. Yjs still handles two devices of the same user. Add shared editing later only if you ask for it (see TODO).

Server rule for each request: a user reads their own notes and notes with `shared = true`. A user writes only to notes with their own `ownerId`.

## 2. Sync design

Rule: the app only adds changes. The app never deletes or overwrites a change.

### Change records

Each edit makes one change record:

`{ id, noteId, kind, payload, deviceId, hlc }`

- `kind = "doc"`: payload is a Yjs update for `title` or `body`.
- `kind = "flag"`: payload is a field name and a value.
- `kind = "blob"`: payload is an image hash (see section 5).

### Client steps

1. The user types. The editor changes the Yjs document.
2. The client writes the change record to the local log in IndexedDB. The UI shows the text at once.
3. A sync loop sends unsent records to the server. It retries with a growing delay.
4. The server stores each record by `id`. A repeated record is ignored. A resend is safe.
5. The server gives each new record a number in order. The client keeps the last number that it saw. It asks for all records after that number.
6. The client applies new records from other devices to its Yjs documents and flags.

### Why this does not lose edits

- Yjs updates commute. Any order of the same set gives the same text.
- Yjs updates are idempotent. The same update twice has no extra effect.
- The client writes to the local log before it sends anything. A crash or a network drop after the write loses nothing.
- The server never sends a "replace" message. It only sends new records.
- A device that is offline for weeks sends its full log when it returns. Yjs merges it.

### Flag rules

| Case | Result |
| --- | --- |
| Pin on device A, text edit on device B | Both stay. They are separate parts. |
| Two devices change the same flag | The change with the latest HLC wins. |
| Trash on A, later text edit on B | The note returns to Notes with the edit. A text edit that is newer than the trash change cancels it. |
| Archive on A, later text edit on B | The note stays archived with the edit. An edit does not change the archive state. |
| Permanent delete on A, later text edit on B | The note returns to Notes with the edit. |

### Permanent delete

"Delete for good" sets `purged`. The note leaves all views. The server keeps the data for 30 days. After 30 days, with no newer edit, the server removes it. This gives a late offline edit time to arrive. The PRD must say so in the Trash text.

### Revisions

The server saves a snapshot of the document at most once per minute of edits, and at each sync from a new device. The History view reads these snapshots. A restore makes a new edit. It does not remove later text.

### Size control

A Yjs document grows with each edit. The server compacts old updates into one update for each note. Compaction runs only when all devices have passed a safe cursor. Compaction keeps the same text and history snapshots. This is a later phase. The ceiling is a very large note with a long edit history.

## 3. Title

### Rules

- A note has a separate title field. The editor shows it at the top, as in the Standard Notes screenshot.
- The note list shows the title in bold.
- If the title is empty, the list shows the first non-empty line of the body, with markdown marks removed.
- If the body is also empty, the list shows "Untitled".
- The note list shows a one-line preview of the body. If the title is empty, the preview starts on the line after the first line.
- A new note has an empty title. The cursor starts in the title field. Enter moves the cursor to the body.

### Settings (stored per device, in IndexedDB, not synced)

| Setting | Values | Default |
| --- | --- | --- |
| Title source | Separate field, or First line of body | Separate field |
| Show preview in list | on, off | on |
| Show date in list | on, off | on |
| Date shown | Edited, Created | Edited |

"First line of body" hides the title field. The title is then the first line, with markdown marks removed. Switching the setting does not change stored data. The title field keeps its text.

Settings do not sync in version 1. This keeps the sync model small. Add a synced settings record only if the user asks for it.

## 4. Editor, copy, and paste

### Storage

The body is plain markdown text. The app stores and syncs exactly what the user typed. Rendering is only a view.

### Edit and Preview

- The toolbar has an Edit and Preview toggle. The default is Edit. Preview is read only.
- Preview supports headings, lists, task lists (`- [ ]`), links, code, quotes, tables, and bare links (auto link).
- Preview does not run raw HTML. `DOMPurify` cleans the output.
- A click on a task box in Preview changes the `[ ]` text in the body. This is a normal edit and it syncs.
- Scroll position stays when the user changes mode.

### Paste

| Clipboard has | Result |
| --- | --- |
| Plain text | The editor inserts the text exactly. No change to spaces, dashes, or line ends. |
| Rich text (HTML) | The editor inserts the plain text version. Version 1 does not convert HTML. |
| A URL, with text selected | The editor makes a markdown link: `[selected](url)`. |
| An image file | See section 5. |
| Very large text (over 1 MB) | The editor inserts it as one edit. The app shows no warning. |

Line ends from Windows (`\r\n`) become `\n` on paste. The app does no other change.

Option for later: a "Paste rich text as markdown" setting with `turndown`. It is not in version 1.

### Copy

- Copy in Edit mode gives plain markdown text.
- Copy in Preview mode gives rich text and plain text. Other apps then show the formatting.
- A "Copy note as markdown" item is in the note menu.

### Editor behavior

- Undo and redo act on the local user's edits only. They do not undo text from another device. Yjs `UndoManager` does this.
- The editor wraps long lines. A line of dashes wraps and does not scroll sideways.
- Lists continue on Enter (`- ` on the next line). A second Enter ends the list.
- The editor never changes the text on its own, other than list continue.

## 5. Images

### Rule

The body never holds image data. The body holds a reference: `![](folio://sha256-<hash>)`.

### Why

Image data in the body would make the text log large. It would slow down every sync and every merge. A file that has a hash as its name never conflicts. The same hash is always the same file.

### Paste and drop

1. The user pastes an image or drops an image file.
2. The client reads the file and finds its SHA-256 hash.
3. The client saves the file in the IndexedDB blob store under the hash.
4. The client inserts `![](folio://sha256-<hash>)` at the cursor.
5. The upload queue sends the file to the server. The upload runs after the text sync. It retries on its own.

### Offline

- The note text syncs even when its image is not yet uploaded.
- A device that does not have the file yet shows a placeholder box: "Image loading".
- The device downloads the file when it sees the reference and has a network.
- The local blob is never removed until the server confirms the upload.

### Limits

- Allowed types: PNG, JPEG, GIF, WebP. Not SVG, because SVG can hold scripts.
- Maximum size: 4 MB for each file. Larger files show an error. The text is not changed.
- The server checks the type from the file bytes, not from the file name.
- Version 1 does not resize images.

### Cleanup

The server never removes a blob in version 1. A history snapshot can still point to it. The ceiling is storage growth. Add a clean up job later.

### Search

Search covers title and body text. Search does not cover image content.

## 6. Search

- Search runs on the local copy. It works offline.
- Version 1 uses a plain case-insensitive substring match on the title and body text.
- The client keeps a plain text copy of each note in IndexedDB for this. The copy updates on each edit.
- The ceiling is slow search with thousands of large notes. Add a full text index then.

## 7. Phases

### Phase 1: Sync core, no UI
- `shared/`: change record types, HLC, flag merge.
- `shared/note.ts`: build a note from a Yjs update set and flag records.
- `server/`: Vercel Functions: `POST /changes`, `GET /changes?after=`, login. Postgres tables for changes, users, and notes. Owner and share checks on every request.
- `client/db.ts`: Dexie log and the sync loop with retry.
- All sync tests in the Tests section pass.

### Phase 2: UI shell
- Three views: Notes, Archived, Trash.
- Note list with search, sort, pin group, counts, title rules.
- Title field and CodeMirror editor with Yjs.
- Dark theme, responsive layout, sync status text.
- Read `/Users/timothy.shee/GitHub/agent-workbench/packages/cli/skills/build-ui.md` before this phase.

### Phase 3: Actions, sharing, and settings
- Pin, archive, restore, trash, empty trash with confirm.
- Share toggle, "Shared with me" view, "Duplicate to my notes".
- Settings screen with the title and list options.

### Phase 4: Markdown and paste
- Edit and Preview toggle, task list click, safe render.
- Paste rules and copy rules.
- Link on paste.

### Phase 5: Images
- Blob store, upload queue, download, placeholder, limits.

### Phase 6: PWA and history
- Service worker and install support.
- History view with restore.
- Server purge after 30 days (Vercel Cron job).

## Tests

### Unit (Vitest)
- Two devices edit different lines. Both edits stay.
- Two devices edit the same line. Both texts stay. No text is lost.
- Two devices edit the same title. Both texts stay.
- The same record set in any order gives the same note.
- The same record sent twice gives one record on the server.
- Trash on A, later edit on B. The note shows in Notes.
- Archive on A, later edit on B. The note stays archived.
- Permanent delete on A, later edit on B. The note shows in Notes.
- Pin on A, edit on B. Both stay.
- Title rule: empty title shows first body line. Empty note shows "Untitled".
- Paste: plain text with tabs and `\r\n` inserts with `\n` and no other change.
- Paste: a URL over selected text makes a markdown link.
- Preview: a `<script>` tag in the body does not run.
- Task click changes `[ ]` to `[x]` in the body.
- Image: the same file pasted twice gives one blob.
- Image: an SVG file is refused. A file over 4 MB is refused.

- Sharing: a private note does not show to the other user.
- Sharing: a shared note shows to the other user. A write from the other user is refused.
- Sharing: Share off removes the note from the other user at the next sync.
- Sharing: "Duplicate to my notes" makes a new private note with a new id.

### Fault tests (Vitest, fake network)
- The network drops at a random point during a send. After retry, the server has each record one time.
- The app closes between the local write and the send. After restart, the record sends.
- Ten offline edits on A and ten on B, with random sync order. Five runs give the same text each time.

### Manual (browser actions)
1. Open the app. Press "+". Type the title "Test". Press Enter. Type "hello". Reload. The note shows "Test" and "hello".
2. Leave the title empty. The list shows the first line of the body.
3. In Settings, set Title source to First line of body. The title field hides. The list shows the first line.
4. Pin the note. It shows at the top of Notes with a pin icon.
5. Archive the note. It shows in Archived only. Trash it. It shows in Trash only. Restore it. It returns to Notes.
6. Type `- [ ] task` and `https://example.com`. Press Preview. The page shows a box and a link. Click the box. Press Edit. The text shows `- [x] task`.
7. Type `<script>alert(1)</script>`. Press Preview. No alert shows.
8. Copy text from a web page. Paste it. The editor shows plain text.
9. Copy a screenshot. Paste it. A reference shows in the body. Preview shows the image.
10. Set the network to offline. Paste a second image. Edit the text. The status shows "Saved on this device". Set the network to online. The status shows "Synced".
11. Open the app in two browser profiles. Go offline in both. Edit the same line in both. Go online in both. Both profiles show both edits.
12. Go offline in profile A. Trash a note. In profile B, edit the note. Go online in both. The note shows in Notes with the edit.
13. Profile B opens the note from step 9 with a network. The image shows after download.

### Manual (backend script)
Write `scripts/sync_check.ts`. It sends two overlapping change sets from two fake devices in a random order, five times. It checks that each run gives the same final note.

## Decided

- Stack: React, CodeMirror, Yjs, Vercel Functions, Postgres, Vercel Blob.
- Two users. Private notes by default. Share a note to make it read only for the other user.
- Rich text paste is plain text in version 1. Markdown conversion is in the TODO.
- Permanent delete keeps data for 30 days on the server.
- Scale is not a goal.

## Open: deploy account

I write the app code first. I add no Vercel project, token, or database link until you answer. Your organization requires that integrations use an organization-owned identity, not a personal account. Tell me if this app is a personal project or a company project. For a company project, ask in #sdo-team for the approved Vercel path. I can write a short summary of the use case for your post.

## TODO (later, not in version 1)

- Paste rich text as markdown. Add a "Paste rich text as markdown" setting. Use `turndown` to convert HTML from the clipboard to markdown. Keep plain text as the default. Unit test: a pasted HTML list becomes a markdown list.
- Shared editing. The other user edits a shared note. Yjs already merges this. Add a per-note "Can edit" option and a server write check.
- Server compaction of old Yjs updates. Skipped because two users make few updates. Add it when the database nears its size limit.
- Login rate limit. Skipped because only two known accounts exist.
- Synced settings across devices.
- Import from a Standard Notes export file.
- Full text search index.
- Image clean up job.
- Image resize on paste.
