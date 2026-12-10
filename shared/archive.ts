import { strToU8, unzipSync, zipSync, type Unzipped, type Zippable } from "fflate";
import { listTitle } from "./note";
import { backupItems, parseStandardNotes } from "./standard-notes";
import { sha256, sniffImageType } from "./text";

export interface ArchiveNote {
  title: string;
  body: string;
  pinned: boolean;
  archived: boolean;
  trashed: boolean;
  createdAt: number;
  editedAt: number;
}

export type ImportedNote = Pick<ArchiveNote, "title" | "body" | "pinned" | "archived" | "trashed">;

export interface ArchiveImage {
  hash: string;
  type: string;
  bytes: Uint8Array;
}

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" };
const LINK = /folio:\/\/sha256-([0-9a-f]{64})/g;
const BACK = /\.\.\/images\/([0-9a-f]{64})\.(?:png|jpe?g|gif|webp)/g;
const NOTE_PATH = /(?:^|\/)(notes|archived|trash)\/((?!\._)[^/]+)\.md$/;
const IMAGE_PATH = /(?:^|\/)images\/([0-9a-f]{64})\.(?:png|jpe?g|gif|webp)$/;
const FRONT = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)(?:\r?\n)?/;

function fileName(title: string, taken: Set<string>, dir: string) {
  const clean = title
    .replace(/[\x00-\x1f\x7f/\\:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "");
  const base = [...clean].slice(0, 100).join("").trim() || "Untitled";
  let name = base;
  for (let i = 2; taken.has(`${dir}/${name.toLowerCase()}`); i++) name = `${base} ${i}`;
  taken.add(`${dir}/${name.toLowerCase()}`);
  return `${dir}/${name}.md`;
}

export function exportZip(notes: ArchiveNote[], images: ArchiveImage[]): Uint8Array {
  const files: Zippable = {};
  const paths = new Map<string, string>();
  for (const img of images) {
    const ext = EXT[img.type];
    if (!ext) continue;
    paths.set(img.hash, `images/${img.hash}.${ext}`);
    files[`images/${img.hash}.${ext}`] = [img.bytes, { level: 0 }];
  }
  const taken = new Set<string>();
  for (const n of notes) {
    const dir = n.trashed ? "trash" : n.archived ? "archived" : "notes";
    const body = n.body.replace(LINK, (m, h: string) => (paths.has(h) ? `../${paths.get(h)}` : m));
    const head = [
      "---",
      `title: ${JSON.stringify(n.title)}`,
      `created: ${new Date(n.createdAt).toISOString()}`,
      `edited: ${new Date(n.editedAt).toISOString()}`,
      `pinned: ${n.pinned}`,
      "---",
      "",
      "",
    ].join("\n");
    files[fileName(listTitle(n.title, n.body, "field"), taken, dir)] = strToU8(head + body);
  }
  return zipSync(files);
}

function readTitle(raw: string | undefined, fallback: string) {
  if (raw === undefined) return fallback;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v === "string") return v;
  } catch {
    /* a plain YAML value */
  }
  return raw;
}

function parseNote(text: string, dir: string, name: string): ImportedNote {
  const m = FRONT.exec(text);
  const meta: Record<string, string> = {};
  for (const line of m?.[1].split(/\r?\n/) ?? []) {
    const kv = /^(\w+):\s*(.*)$/.exec(line);
    if (kv) meta[kv[1]] = kv[2].trim();
  }
  return {
    title: readTitle(meta.title, name),
    body: (m ? text.slice(m[0].length) : text).replace(BACK, (_, h: string) => `folio://sha256-${h}`),
    pinned: meta.pinned === "true",
    archived: dir === "archived",
    trashed: dir === "trash",
  };
}

export async function importZip(bytes: Uint8Array): Promise<{ notes: ImportedNote[]; images: ArchiveImage[] }> {
  const notes: ImportedNote[] = [];
  const images: ArchiveImage[] = [];
  const utf8 = new TextDecoder("utf-8", { fatal: true });
  let files: Unzipped;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error("Could not read the zip file.");
  }
  for (const [path, data] of Object.entries(files)) {
    if (/\.(json|txt)$/i.test(path)) {
      const text = new TextDecoder().decode(data);
      if (backupItems(text)) notes.push(...parseStandardNotes(text));
      continue;
    }
    const img = IMAGE_PATH.exec(path);
    if (img) {
      const type = sniffImageType(data);
      if (type && (await sha256(data)) === img[1]) images.push({ hash: img[1], type, bytes: data });
      continue;
    }
    const note = NOTE_PATH.exec(path);
    if (!note) continue;
    try {
      notes.push(parseNote(utf8.decode(data), note[1], note[2]));
    } catch {
      /* skip a file that is not UTF-8 text */
    }
  }
  return { notes, images };
}
