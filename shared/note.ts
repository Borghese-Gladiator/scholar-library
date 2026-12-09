import * as Y from "yjs";
import { hlcWall } from "./hlc";
import { parseTasks, type Task } from "./tasks";
import { fromB64 } from "./text";
import { FLAGS, type Change, type FlagName } from "./types";

export const REMOTE = Symbol("remote");

export interface NoteState {
  id: string;
  ownerId: string;
  doc: Y.Doc;
  flags: Partial<Record<FlagName, { v: boolean; hlc: string }>>;
  lastDocHlc: string;
  createdHlc: string;
}

export interface NoteView {
  id: string;
  ownerId: string;
  mine: boolean;
  title: string;
  body: string;
  pinned: boolean;
  archived: boolean;
  trashed: boolean;
  purged: boolean;
  shared: boolean;
  createdAt: number;
  editedAt: number;
  tasks: Task[];
}

export function newNote(id: string, ownerId = ""): NoteState {
  return { id, ownerId, doc: new Y.Doc(), flags: {}, lastDocHlc: "", createdHlc: "" };
}

export function applyChange(n: NoteState, c: Change) {
  if (c.ownerId) n.ownerId = c.ownerId;
  if (c.kind === "doc") {
    Y.applyUpdate(n.doc, fromB64(c.payload), REMOTE);
    if (c.hlc > n.lastDocHlc) n.lastDocHlc = c.hlc;
  } else if (c.kind === "flag") {
    const { f, v } = JSON.parse(c.payload) as { f: FlagName; v: boolean };
    if ((FLAGS as readonly string[]).includes(f)) {
      const cur = n.flags[f];
      if (!cur || c.hlc > cur.hlc) n.flags[f] = { v: !!v, hlc: c.hlc };
    }
  }
  if (!n.createdHlc || c.hlc < n.createdHlc) n.createdHlc = c.hlc;
}

export const flagPayload = (f: FlagName, v: boolean) => JSON.stringify({ f, v });

export function viewOf(n: NoteState, me: string): NoteView {
  const on = (f: FlagName) => !!n.flags[f]?.v;
  const stale = (f: FlagName) => on(f) && !(n.lastDocHlc > n.flags[f]!.hlc);
  const body = n.doc.getText("body").toString();
  return {
    id: n.id,
    ownerId: n.ownerId,
    mine: n.ownerId === me,
    title: n.doc.getText("title").toString(),
    body,
    pinned: on("pinned"),
    archived: on("archived"),
    trashed: stale("trashed"),
    purged: stale("purged"),
    shared: on("shared"),
    createdAt: hlcWall(n.createdHlc),
    editedAt: hlcWall(n.lastDocHlc) || hlcWall(n.createdHlc),
    tasks: parseTasks(body),
  };
}

const hasWord = (s: string) => /[\p{L}\p{N}]/u.test(s);

export function stripMd(line: string) {
  return line
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/, "")
    .replace(/[*_`~]/g, "")
    .trim();
}

const contentLines = (body: string) => body.split("\n").filter((l) => hasWord(stripMd(l)));

export const firstLine = (body: string) => stripMd(contentLines(body)[0] ?? "");

export type TitleSource = "field" | "firstLine";

export function listTitle(title: string, body: string, source: TitleSource) {
  const own = source === "field" ? title.trim() : "";
  return own || firstLine(body) || "Untitled";
}

export function listPreview(title: string, body: string, source: TitleSource) {
  const lines = contentLines(body);
  const usedFirst = !(source === "field" && title.trim());
  return lines
    .slice(usedFirst ? 1 : 0)
    .map(stripMd)
    .join(" ")
    .replace(/\s+/g, " ")
    .slice(0, 140);
}
