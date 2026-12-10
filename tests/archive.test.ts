import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { exportZip, importZip, type ArchiveNote } from "../shared/archive";
import { sha256 } from "../shared/text";

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const at = Date.UTC(2026, 11, 9, 10);
const note = (n: Partial<ArchiveNote>): ArchiveNote => ({
  title: "",
  body: "",
  pinned: false,
  archived: false,
  trashed: false,
  createdAt: at,
  editedAt: at,
  ...n,
});

describe("archive", () => {
  it("exports notes and an image, and imports the same data back", async () => {
    const h = await sha256(png);
    const notes = [
      note({ title: "Plan", body: `Buy milk ![](folio://sha256-${h})`, pinned: true }),
      note({ title: "Old", body: "\n---\nkept", archived: true }),
      note({ title: "", body: "", trashed: true }),
    ];
    const zip = exportZip(notes, [{ hash: h, type: "image/png", bytes: png }]);
    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual(["archived/Old.md", `images/${h}.png`, "notes/Plan.md", "trash/Untitled.md"]);
    const plan = strFromU8(files["notes/Plan.md"]);
    expect(plan).toBe(
      `---\ntitle: "Plan"\ncreated: 2026-12-09T10:00:00.000Z\nedited: 2026-12-09T10:00:00.000Z\npinned: true\n---\n\nBuy milk ![](../images/${h}.png)`,
    );

    const back = await importZip(zip);
    expect(back.notes).toEqual(
      expect.arrayContaining(notes.map(({ title, body, pinned, archived, trashed }) => ({ title, body, pinned, archived, trashed }))),
    );
    expect(back.notes).toHaveLength(3);
    expect(back.images).toEqual([{ hash: h, type: "image/png", bytes: png }]);
  });

  it("names files safely and numbers duplicate names", () => {
    const zip = exportZip([note({ title: 'a/b: "c"?' }), note({ title: "Plan" }), note({ title: "plan" })], []);
    expect(Object.keys(unzipSync(zip)).sort()).toEqual(["notes/Plan.md", "notes/a b c.md", "notes/plan 2.md"]);
  });

  it("skips an image with a wrong hash and a file that is not UTF-8", async () => {
    const zip = zipSync({
      [`images/${"0".repeat(64)}.png`]: png,
      "notes/Bad.md": Uint8Array.from([0xff, 0xfe, 0xfd]),
      "notes/Plain.md": strToU8("no front matter"),
    });
    expect(await importZip(zip)).toEqual({
      notes: [{ title: "Plain", body: "no front matter", pinned: false, archived: false, trashed: false }],
      images: [],
    });
  });
});
