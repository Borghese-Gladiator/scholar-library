# Scholar's Library: Product Requirements

## 1. Summary

Scholar's Library is a plain-text notes app. It copies the core of Standard Notes, without the privacy features. Its main goal is to never lose an edit, even when the device is offline or the sync runs at a bad time.

## 2. Problem

Standard Notes sync can delete changes. This happens when two devices edit the same note, or when a device goes online and offline fast. The user then sees a "Conflicts" view with duplicate notes, or loses text.

A notes app must keep every typed character. Scholar's Library makes this a hard rule.

## 3. Goals

1. No edit is ever lost. This holds offline, online, and across devices.
2. The app works fully offline. Read, create, edit, pin, archive, and trash all work with no network.
3. Sync is invisible. The user does not manage it.
4. The app looks and feels like Standard Notes: a list of notes and an editor.

## 4. Non-goals (version 1)

- No encryption and no privacy features.
- No tags, folders, files, or starred view.
- No shared editing. Shared notes are read only for the other user.
- No more than two users. No sign up page.
- No WYSIWYG editor. Notes are plain markdown text. A Preview mode shows the rendered view.
- No native mobile app. A PWA covers phone use.

## 5. Users

Two users. Each user has many devices: a laptop and a phone. Each user writes lists, to-dos, and reference notes. Each user pins the notes that matter most.

Notes are private by default. A user can share a note. The other user then sees it, read only. This lets each user see what the other user works on. Scale is not a goal. The app serves two people.

## 6. Views

The left menu has five views.

| View | Content |
| --- | --- |
| Notes | All notes that are not archived and not in trash. Notes with an open priority 1 task show first, then pinned notes. |
| Priority | The open tasks with a priority mark, from all notes in the Notes view. Grouped by priority. |
| Archived | Notes that the user archived. They leave the Notes view. |
| Trash | Notes that the user deleted. The user can restore them or delete them for good. |
| Shared with me | Notes that the other user shared. Read only. Sorted by last update. |

Pinned notes are not a separate view. They are a group at the top of the Notes view. They show a pin icon.

Each view shows a count.

## 7. Functional requirements

### 7.1 Notes

- F1. The user creates a note with the "+" button.
- F2. A note has a separate title field and a body. If the title is empty, the list shows the first line of the body. If the note is empty, the list shows "Untitled".
- F3. The editor saves on every change. There is no save button.
- F4. The list shows the title, a one-line preview, and the edit date.
- F5. Search filters the list by title and body. Search works offline.
- F6. The user sorts by edit date, created date, or title.

### 7.2 Pin

- F7. The user pins and unpins a note from the editor toolbar.
- F8. Pinned notes stay at the top of the Notes view, in the chosen sort order.

### 7.3 Archive

- F9. The user archives a note from the editor menu.
- F10. An archived note shows only in Archived.
- F11. The user unarchives a note. The note returns to Notes.
- F12. A pinned note that the user archives keeps its pin state.

### 7.4 Trash

- F13. The user moves a note to Trash from the editor menu.
- F14. The user restores a note from Trash. The note returns to where it was before: Notes, or Archived if it was archived.
- F15. The user deletes a note for good from Trash. An "Empty trash" action deletes all of them. The server keeps the data for 30 days, so a late offline edit can still restore the note.
- F16. The user must confirm a permanent delete.
- F17. Trash does not delete notes by itself in version 1.

### 7.5 Editor, markdown, and paste

- F21. The body is plain markdown text. The app stores exactly what the user types.
- F22. An Edit and Preview toggle switches the view. Preview is read only.
- F23. Preview shows headings, lists, task lists, links, bare links, code, quotes, and tables.
- F24. Preview does not run raw HTML or scripts.
- F25. A click on a task box in Preview changes the text `[ ]` to `[x]`, and back.
- F26. Rich text from a web page or a document pastes as markdown. Headings, bold, italics, links, lists, quotes, and code keep their format. Images, scripts, and styles drop out. A paste with no format pastes the plain text exactly.
- F27. A URL pasted over selected text makes a markdown link.
- F28. Copy in Edit mode gives plain markdown. Copy in Preview mode gives rich text and plain text.
- F29. Undo and redo act on the local user's edits only.

### 7.6 Images

- F30. The user pastes or drops an image into a note. The note shows it in Preview.
- F31. The body holds a short reference. It does not hold image data.
- F32. Images work offline. The upload runs later and retries on its own.
- F33. Allowed types are PNG, JPEG, GIF, and WebP. The maximum size is 4 MB for each image.
- F34. A device that has not downloaded an image yet shows a placeholder.

### 7.7 Settings

Settings are stored on each device. They do not sync in version 1.

- F35. Title source: separate field, or first line of body. The default is separate field.
- F36. The user shows or hides the body preview and the date in the list.
- F37. The user picks Edited date or Created date for the list.

### 7.8 Sharing

- F38. Each note is private by default.
- F39. The owner turns Share on or off for a note.
- F40. The other user sees a shared note in "Shared with me". The note shows the owner name and the last update time.
- F41. The other user cannot edit, pin, archive, or trash a shared note.
- F42. The other user duplicates a shared note into a new private note.
- F43. When the owner turns Share off, or trashes the note, the note leaves the other user's view at the next sync.

### 7.8a Task priority

- F44. A task line can have a priority mark: `!1` (high), `!2`, or `!3`. Example: `- [ ] Call the bank !1`. The mark needs a space or the line start before it, and a space or the line end after it. A task line in a code block does not count.
- F45. Preview shows the mark as a P1, P2, or P3 chip.
- F46. The Priority view lists the open tasks with a mark, from the notes in the Notes view. A tick closes the task in its note. A click opens the note.
- F47. In the Notes view, a note with an open `!1` task shows in a "Priority" group above "Pinned".

### 7.9 Layout

- F18. Desktop shows three columns: views, note list, and editor.
- F19. Phone shows one column at a time. A back button returns to the list.
- F20. The default theme is dark.

## 8. Offline and sync requirements

This is the core of the product.

- S1. Every change writes to local storage first. The UI never waits for the network.
- S2. The app works with no network after the first load.
- S3. Sync runs in the background. It retries on its own when the network returns.
- S4. The server never deletes or overwrites data that it did not first save as a revision.
- S5. Two devices that edit the same note both keep their text. The app merges the text with a CRDT. The merge never fails and never makes a hidden duplicate note.
- S6. A delete never wins over a newer edit. If device A trashes a note and device B edits it later, the note returns to Notes with the edit.
- S7. Sync is safe to repeat. The same change sent twice has the same result as one time.
- S8. The app keeps a revision history for each note. The user can see and restore old versions.
- S9. The app shows a small status: "Saved on this device", "Syncing", or "Synced".
- S10. A device that is offline for a long time syncs with no loss when it returns.

### Sync rules in plain words

| Case | Result |
| --- | --- |
| Edit offline, then sync | The edit reaches the server and other devices. |
| Two devices edit different parts of a note | The app merges both edits. |
| Two devices edit the same line | The app keeps the text of both edits. No text is lost. |
| One device edits, one device trashes | The edit wins if it is newer. The note returns to Notes. |
| One device edits, one device archives | The note stays archived with the edit. |
| One device deletes for good, one device edits later | The edit wins. The note returns to Notes. |
| An image is pasted offline | The note text syncs first. The image uploads later. |
| One device pins, one device edits the text | Both changes stay. Pin and text are separate fields. |
| The network drops during sync | The app retries. No data is lost or doubled. |

## 9. How to use Scholar's Library

1. Open the app in a browser. Install it to the home screen or desktop.
2. Sign in once with your email and password.
3. To show a note to the other user, open the note menu and turn on Share. The other user sees it in "Shared with me".
3. Press "+" to create a note. Type. The note saves by itself.
4. Press the pin icon to pin the note. It moves to the top of Notes.
5. Open the "..." menu to archive the note or move it to Trash.
6. Open Archived or Trash from the left menu. Open a note and use the menu to restore it.
7. Go offline. Keep working. The status shows "Saved on this device".
8. Go online. The status changes to "Syncing", then "Synced". Other devices show the same notes.
9. To see old text, open the note menu and choose "History".

## 10. Success measures

- M1. A test that edits one note on two devices offline and then syncs loses zero characters.
- M2. A test that drops the network at a random time during sync loses zero edits.
- M3. The editor shows typed text in less than 50 ms with no network.
- M4. The app loads and works offline on the second visit.

## 11. Open questions

1. Which Vercel account owns the deploy? See the open item in `plan.md`.
2. Do we keep all revisions? The plan assumes: yes.

Decided: two fixed accounts with email and password. Postgres on Vercel. Rich text pastes as markdown. Permanent delete keeps data for 30 days.

Decided: "Import notes" in Settings reads a decrypted Standard Notes backup file (`.txt` or `.json`), or a zip that holds one. Each note becomes a new note, with its title, text, pinned, archived and trashed state. A Super note keeps only its text, with one line for each paragraph. The import skips tags and other items that are not notes. An encrypted backup gives an error that tells the user to export a decrypted backup.
