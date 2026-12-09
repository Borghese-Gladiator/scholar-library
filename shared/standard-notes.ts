import type { ImportedNote } from "./archive";

const ENCRYPTED = "This backup is encrypted. In Standard Notes, export a decrypted backup.";

interface Item {
  content_type?: unknown;
  deleted?: unknown;
  content?: unknown;
}

interface NoteContent {
  title?: unknown;
  text?: unknown;
  trashed?: unknown;
  noteType?: unknown;
  appData?: { "org.standardnotes.sn"?: { pinned?: unknown; archived?: unknown } };
}

interface LexNode {
  type?: string;
  text?: unknown;
  children?: LexNode[];
}

const INLINE = new Set(["link", "autolink"]);

function lexicalText(n: LexNode): string {
  if (typeof n.text === "string") return n.text;
  if (n.type === "linebreak") return "\n";
  const kids = n.children ?? [];
  return kids.map(lexicalText).join(kids.some((k) => k.children && !INLINE.has(k.type ?? "")) ? "\n" : "");
}

function superText(text: string) {
  try {
    return lexicalText((JSON.parse(text) as { root: LexNode }).root);
  } catch {
    return text;
  }
}

export function backupItems(text: string): Item[] | null {
  try {
    const items: unknown = (JSON.parse(text) as { items?: unknown } | null)?.items;
    return Array.isArray(items) ? (items as Item[]) : null;
  } catch {
    return null;
  }
}

export function parseStandardNotes(text: string): ImportedNote[] {
  const items = backupItems(text)?.filter((it) => it && typeof it === "object" && it.deleted !== true);
  if (!items) throw new Error("This file is not a Standard Notes backup.");
  if (items.some((it) => typeof it.content === "string")) throw new Error(ENCRYPTED);
  return items
    .filter((it) => it.content_type === "Note" && it.content && typeof it.content === "object")
    .map((it) => {
      const c = it.content as NoteContent;
      const sn = c.appData?.["org.standardnotes.sn"];
      const body = typeof c.text === "string" ? c.text : "";
      return {
        title: typeof c.title === "string" ? c.title : "",
        body: c.noteType === "super" ? superText(body) : body,
        pinned: sn?.pinned === true,
        archived: sn?.archived === true,
        trashed: c.trashed === true,
      };
    });
}
