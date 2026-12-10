import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { importZip } from "../shared/archive";
import { parseStandardNotes } from "../shared/standard-notes";

const note = (title: string, text: string, extra: Record<string, unknown> = {}, sn: Record<string, unknown> = {}) => ({
  uuid: title,
  content_type: "Note",
  content: { title, text, references: [], appData: { "org.standardnotes.sn": sn }, ...extra },
});

const lexical = JSON.stringify({
  root: {
    type: "root",
    children: [
      { type: "heading", children: [{ type: "text", text: "Plan" }] },
      { type: "paragraph", children: [{ type: "text", text: "Buy " }, { type: "link", children: [{ type: "text", text: "milk" }] }] },
      { type: "paragraph", children: [] },
      { type: "list", children: [{ type: "listitem", children: [{ type: "text", text: "one" }] }, { type: "listitem", children: [{ type: "text", text: "two" }] }] },
      { type: "code", children: [{ type: "code-highlight", text: "a" }, { type: "linebreak" }, { type: "code-highlight", text: "b" }] },
    ],
  },
});

const backup = JSON.stringify({
  version: "004",
  items: [
    note("A", "alpha", {}, { pinned: true }),
    note("B", "beta", {}, { archived: true }),
    note("C", "gamma", { trashed: true }),
    { ...note("Gone", "x"), deleted: true },
    { uuid: "gone", content_type: "Note", deleted: true },
    { uuid: "t", content_type: "Tag", content: { title: "work", references: [] } },
    note("S", lexical, { noteType: "super" }),
  ],
});

describe("parseStandardNotes", () => {
  it("reads notes and flags, reads Super text, and skips tags and deleted items", () => {
    expect(parseStandardNotes(backup)).toEqual([
      { title: "A", body: "alpha", pinned: true, archived: false, trashed: false },
      { title: "B", body: "beta", pinned: false, archived: true, trashed: false },
      { title: "C", body: "gamma", pinned: false, archived: false, trashed: true },
      { title: "S", body: "Plan\nBuy milk\n\none\ntwo\na\nb", pinned: false, archived: false, trashed: false },
    ]);
  });

  it("throws for an encrypted backup and for a file that is not a backup", () => {
    const enc = JSON.stringify({ keyParams: {}, items: [{ uuid: "1", content_type: "Note", content: "004:abc", enc_item_key: "004:def" }] });
    expect(() => parseStandardNotes(enc)).toThrow("This backup is encrypted. In Standard Notes, export a decrypted backup.");
    expect(() => parseStandardNotes("just text")).toThrow("This file is not a Standard Notes backup.");
  });

  it("imports the backup file from a zip and ignores the other text files", async () => {
    const zip = zipSync({
      "Standard Notes Backup and Import File.txt": strToU8(backup),
      "Items/Note/A-1.txt": strToU8("alpha"),
      "Items/Tag/work-2.txt": strToU8('{"title":"work"}'),
    });
    const { notes } = await importZip(zip);
    expect(notes.map((n) => n.title)).toEqual(["A", "B", "C", "S"]);
  });
});
