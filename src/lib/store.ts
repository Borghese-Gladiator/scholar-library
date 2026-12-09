import * as Y from "yjs";
import { Hlc } from "../../shared/hlc";
import {
  REMOTE,
  applyChange,
  flagPayload,
  listTitle,
  newNote,
  viewOf,
  type NoteState,
  type NoteView,
  type TitleSource,
} from "../../shared/note";
import { hasUrgent, type Task } from "../../shared/tasks";
import { applyTextDiff, toB64, toggleTask } from "../../shared/text";
import type { Change, FlagName } from "../../shared/types";
import { LibraryDb, toChange, type DraftRow, type LogRow } from "./db";

export interface User {
  id: string;
  email: string;
  name: string;
}

export type ViewKind = "notes" | "priority" | "archived" | "trash" | "shared";
export type PriorityTask = { note: NoteView; task: Task };
export type SortKey = "edited" | "created" | "title";
export type Status = "saved" | "syncing" | "synced" | "auth";

interface Entry {
  state: NoteState;
  view: NoteView | null;
  hay: string | null;
}

interface Draft {
  key: string;
  noteId: string;
  payload: Uint8Array;
  hlc: string;
}

const GROUPED: ViewKind[] = ["notes", "archived"];

class Store {
  user!: User;
  db!: LibraryDb;
  hlc!: Hlc;
  deviceId = "";
  own = new Map<string, Entry>();
  shared = new Map<string, Entry>();
  owners: Record<string, string> = {};
  authLost = false;
  syncing = false;
  pending = false;
  version = 0;
  onKick: () => void = () => {};

  private listeners = new Set<() => void>();
  private drafts = new Map<string, Draft>();
  private tab = crypto.randomUUID();
  private counter = 0;
  private sealTimer: ReturnType<typeof setTimeout> | undefined;
  private firstDraftAt = 0;
  private channel?: BroadcastChannel;

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };

  getVersion = () => this.version;

  bump() {
    this.version++;
    for (const l of this.listeners) l();
  }

  get status(): Status {
    if (this.authLost) return "auth";
    if (this.syncing) return "syncing";
    if (this.pending || !navigator.onLine) return "saved";
    return "synced";
  }

  private entry(map: Map<string, Entry>, id: string, ownerId: string, local: boolean): Entry {
    let e = map.get(id);
    if (!e) {
      const made: Entry = { state: newNote(id, ownerId), view: null, hay: null };
      e = made;
      map.set(id, made);
      if (local) {
        made.state.doc.on("update", (u: Uint8Array, origin: unknown) => {
          if (origin !== REMOTE) this.localUpdate(made, u);
        });
      }
    }
    return e;
  }

  private touch(e: Entry) {
    e.view = null;
    e.hay = null;
  }

  async init(user: User) {
    this.user = user;
    this.db = new LibraryDb(user.id);
    let dev = localStorage.getItem("folio:device");
    if (!dev) {
      dev = crypto.randomUUID();
      localStorage.setItem("folio:device", dev);
    }
    this.deviceId = dev;
    this.hlc = new Hlc(dev);

    const rows = await this.db.log.toArray();
    for (const r of rows) this.applyOwn(r);

    const left: { noteId: string; payload: string; hlc: string; key?: string }[] = await this.db.drafts.toArray();
    left.push(...this.readMirror());
    if (left.length) {
      const sealed: LogRow[] = left.map((d) => this.draftRow(d));
      await this.db.transaction("rw", this.db.log, this.db.drafts, async () => {
        await this.db.log.bulkAdd(sealed);
        await this.db.drafts.clear();
      });
      this.writeMirror();
      for (const r of sealed) this.applyOwn(r);
    }

    const sh = (await this.db.meta.get("shared"))?.value as { changes: Change[]; owners: Record<string, string> } | undefined;
    if (sh) this.applyShared(sh.changes, sh.owners);

    await this.refreshPending();

    this.channel = new BroadcastChannel(`folio-${user.id}`);
    this.channel.onmessage = (ev: MessageEvent<Change[]>) => {
      for (const c of ev.data) this.applyOwn(c);
      this.bump();
    };
    const seal = () => void this.sealDrafts();
    window.addEventListener("pagehide", seal);
    document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && seal());
    this.bump();
  }

  private draftRow(d: { noteId: string; payload: string; hlc: string }): LogRow {
    return {
      id: crypto.randomUUID(),
      noteId: d.noteId,
      kind: "doc",
      payload: d.payload,
      deviceId: this.deviceId,
      hlc: d.hlc,
      ownerId: this.user.id,
      synced: 0,
    };
  }

  private applyOwn(c: Change) {
    this.hlc.observe(c.hlc);
    const e = this.entry(this.own, c.noteId, c.ownerId ?? this.user.id, true);
    applyChange(e.state, c);
    this.touch(e);
  }

  private localUpdate(e: Entry, u: Uint8Array) {
    const id = e.state.id;
    const hlc = this.hlc.next();
    e.state.lastDocHlc = hlc;
    if (!e.state.createdHlc) e.state.createdHlc = hlc;
    this.touch(e);
    const prev = this.drafts.get(id);
    const payload = prev ? Y.mergeUpdates([prev.payload, u]) : u;
    const key = prev?.key ?? `${this.tab}:${++this.counter}`;
    this.drafts.set(id, { key, noteId: id, payload, hlc });
    if (!prev) this.firstDraftAt = Date.now();
    const row: DraftRow = { key, noteId: id, payload: toB64(payload), hlc };
    void this.db.drafts.put(row);
    this.writeMirror();
    this.pending = true;
    this.scheduleSeal();
    this.bump();
  }

  private scheduleSeal() {
    clearTimeout(this.sealTimer);
    const wait = Date.now() - this.firstDraftAt > 5000 ? 0 : 1000;
    this.sealTimer = setTimeout(() => void this.sealDrafts(), wait);
  }

  async sealDrafts() {
    clearTimeout(this.sealTimer);
    const batch = [...this.drafts.values()];
    if (!batch.length) return;
    this.drafts.clear();
    const rows = batch.map((d) => this.draftRow({ noteId: d.noteId, payload: toB64(d.payload), hlc: d.hlc }));
    try {
      await this.db.transaction("rw", this.db.log, this.db.drafts, async () => {
        await this.db.log.bulkAdd(rows);
        await this.db.drafts.bulkDelete(batch.map((d) => d.key));
      });
    } catch (err) {
      for (const d of batch) if (!this.drafts.has(d.noteId)) this.drafts.set(d.noteId, d);
      throw err;
    }
    this.writeMirror();
    this.channel?.postMessage(rows.map(toChange));
    this.onKick();
  }

  private get mirrorKey() {
    return `folio:drafts:${this.user.id}:${this.tab}`;
  }

  private writeMirror() {
    try {
      if (!this.drafts.size) localStorage.removeItem(this.mirrorKey);
      else
        localStorage.setItem(
          this.mirrorKey,
          JSON.stringify([...this.drafts.values()].map((d) => ({ noteId: d.noteId, payload: toB64(d.payload), hlc: d.hlc }))),
        );
    } catch {
      /* storage full or blocked: the IndexedDB draft is still written */
    }
  }

  private readMirror() {
    const out: { noteId: string; payload: string; hlc: string }[] = [];
    try {
      const prefix = `folio:drafts:${this.user.id}:`;
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (!k?.startsWith(prefix)) continue;
        out.push(...JSON.parse(localStorage.getItem(k) ?? "[]"));
        localStorage.removeItem(k);
      }
    } catch {
      /* ignore a corrupt mirror */
    }
    return out;
  }

  private async persist(c: Change) {
    await this.db.log.add({ ...c, synced: 0 });
    this.channel?.postMessage([c]);
    this.onKick();
  }

  private mint(noteId: string, kind: Change["kind"], payload: string): Change {
    return {
      id: crypto.randomUUID(),
      noteId,
      kind,
      payload,
      deviceId: this.deviceId,
      hlc: this.hlc.next(),
      ownerId: this.user.id,
    };
  }

  createNote(init?: { title?: string; body?: string }) {
    const id = crypto.randomUUID();
    const c = this.mint(id, "create", "");
    this.applyOwn(c);
    this.pending = true;
    void this.persist(c);
    if (init?.title) this.setText(id, "title", init.title);
    if (init?.body) this.setText(id, "body", init.body);
    this.bump();
    return id;
  }

  setFlag(id: string, f: FlagName, v: boolean) {
    const e = this.own.get(id);
    if (!e) return;
    const c = this.mint(id, "flag", flagPayload(f, v));
    applyChange(e.state, c);
    this.touch(e);
    this.pending = true;
    void this.persist(c);
    this.bump();
  }

  setText(id: string, field: "title" | "body", value: string) {
    const e = this.own.get(id);
    if (e) applyTextDiff(e.state.doc.getText(field), value);
  }

  tick(id: string, line: number) {
    const v = this.viewById(id);
    const next = v && toggleTask(v.body, line);
    if (next != null) this.setText(id, "body", next);
  }

  text(id: string, field: "title" | "body") {
    return (this.own.get(id) ?? this.shared.get(id))?.state.doc.getText(field) ?? null;
  }

  async ingest(changes: Change[]) {
    const have = await this.db.log.bulkGet(changes.map((c) => c.id));
    const fresh: LogRow[] = [];
    const known: Change[] = [];
    changes.forEach((c, i) => {
      const h = have[i];
      if (!h) fresh.push({ ...c, synced: 1 });
      else if (h.synced !== 1 || h.seq !== c.seq) known.push(c);
    });
    await this.db.transaction("rw", this.db.log, async () => {
      await this.db.log.bulkAdd(fresh);
      for (const c of known) await this.db.log.update(c.id, { synced: 1, seq: c.seq });
    });
    for (const c of fresh) this.applyOwn(c);
    if (fresh.length) this.bump();
  }

  async setShared(changes: Change[], owners: Record<string, string>) {
    this.applyShared(changes, owners);
    await this.db.meta.put({ key: "shared", value: { changes, owners } });
    this.bump();
  }

  private applyShared(changes: Change[], owners: Record<string, string>) {
    const ids = new Set(changes.map((c) => c.noteId));
    for (const id of [...this.shared.keys()]) if (!ids.has(id)) this.shared.delete(id);
    for (const c of changes) {
      const e = this.entry(this.shared, c.noteId, c.ownerId ?? "", false);
      applyChange(e.state, c);
      this.touch(e);
    }
    this.owners = owners;
  }

  async refreshPending() {
    const unsynced = await this.db.log.where("synced").equals(0).count();
    this.pending = unsynced > 0 || this.drafts.size > 0;
  }

  setSyncing(v: boolean) {
    this.syncing = v;
    this.bump();
  }

  private view(e: Entry) {
    return (e.view ??= viewOf(e.state, this.user.id));
  }

  private hay(e: Entry) {
    const v = this.view(e);
    return (e.hay ??= `${v.title}\n${v.body}`.toLowerCase());
  }

  viewById(id: string | null): NoteView | null {
    if (!id) return null;
    const e = this.own.get(id) ?? this.shared.get(id);
    return e ? this.view(e) : null;
  }

  ownerName(v: NoteView) {
    return this.owners[v.ownerId] ?? "Someone";
  }

  select(kind: ViewKind, query: string, sort: SortKey, source: TitleSource): NoteView[] {
    const src = kind === "shared" ? this.shared : this.own;
    const q = query.trim().toLowerCase();
    const out: NoteView[] = [];
    for (const e of src.values()) {
      const v = this.view(e);
      if (v.purged) continue;
      const ok =
        kind === "notes" ? !v.archived && !v.trashed :
        kind === "archived" ? v.archived && !v.trashed :
        kind === "trash" ? v.trashed :
        !v.trashed;
      if (!ok) continue;
      if (q && !this.hay(e).includes(q)) continue;
      out.push(v);
    }
    const key = (v: NoteView) => (sort === "created" ? v.createdAt : v.editedAt);
    out.sort((a, b) => {
      if (kind === "notes" && hasUrgent(a.tasks) !== hasUrgent(b.tasks)) return hasUrgent(a.tasks) ? -1 : 1;
      if (GROUPED.includes(kind) && a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sort === "title") return listTitle(a.title, a.body, source).localeCompare(listTitle(b.title, b.body, source), undefined, { sensitivity: "base" });
      return key(b) - key(a);
    });
    return out;
  }

  priorityTasks(query: string): PriorityTask[] {
    const q = query.trim().toLowerCase();
    const out: PriorityTask[] = [];
    for (const e of this.own.values()) {
      const v = this.view(e);
      if (v.purged || v.archived || v.trashed) continue;
      for (const t of v.tasks) {
        if (t.done || !t.priority) continue;
        if (q && !t.text.toLowerCase().includes(q)) continue;
        out.push({ note: v, task: t });
      }
    }
    out.sort((a, b) => a.task.priority! - b.task.priority! || b.note.editedAt - a.note.editedAt || a.task.line - b.task.line);
    return out;
  }

  counts(): Record<ViewKind, number> {
    const n = (k: ViewKind) => this.select(k, "", "edited", "field").length;
    return {
      notes: n("notes"),
      priority: this.priorityTasks("").length,
      archived: n("archived"),
      trash: n("trash"),
      shared: n("shared"),
    };
  }

  async history(id: string) {
    await this.sealDrafts();
    const rows = (await this.db.log.where("noteId").equals(id).toArray()).filter((r) => r.kind === "doc");
    rows.sort((a, b) => (a.hlc < b.hlc ? -1 : 1));
    const doc = new Y.Doc();
    const snaps: { at: number; body: string }[] = [];
    const text = doc.getText("body");
    let lastWall = 0;
    let lastBody = "";
    const flush = () => lastWall && snaps.push({ at: lastWall, body: lastBody });
    for (const r of rows) {
      const wall = Number(r.hlc.slice(0, 13));
      if (lastWall && wall - lastWall > 120_000) flush();
      Y.applyUpdate(doc, Uint8Array.from(atob(r.payload), (ch) => ch.charCodeAt(0)));
      lastWall = wall;
      lastBody = text.toString();
    }
    flush();
    return snaps.reverse();
  }
}

export const store = new Store();
