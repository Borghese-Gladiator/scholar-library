import { toast } from "sonner";
import { exportZip, importZip, type ArchiveImage, type ImportedNote } from "../../shared/archive";
import { parseStandardNotes } from "../../shared/standard-notes";
import { imageBlob, saveImage } from "./images";
import { store } from "./store";
import { syncNow } from "./sync";

const pad = (n: number) => String(n).padStart(2, "0");

export async function exportAll() {
  try {
    await syncNow();
    while (store.syncing) await new Promise((r) => setTimeout(r, 100));
    const notes = (["notes", "archived", "trash"] as const).flatMap((k) => store.select(k, "", "created", "field"));
    const hashes = new Set(notes.flatMap((n) => [...n.body.matchAll(/folio:\/\/sha256-([0-9a-f]{64})/g)].map((m) => m[1])));
    const images: ArchiveImage[] = [];
    for (const hash of hashes) {
      const row = await imageBlob(hash);
      if (row) images.push({ hash, type: row.type, bytes: new Uint8Array(await row.data.arrayBuffer()) });
    }
    const zip = exportZip(notes, images);
    const d = new Date();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
    a.download = `scholar-library-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  } catch {
    toast.error("Could not export the notes. Try again.");
  }
}

export async function importNotes(notes: ImportedNote[], images: ArchiveImage[]) {
  for (const img of images) await saveImage(new Blob([img.bytes as BlobPart], { type: img.type }));
  for (const n of notes) {
    const id = store.createNote({ title: n.title, body: n.body });
    if (n.pinned) store.setFlag(id, "pinned", true);
    if (n.archived) store.setFlag(id, "archived", true);
    if (n.trashed) store.setFlag(id, "trashed", true);
    await store.sealDrafts();
  }
  return notes.length;
}

export async function importFile(file: File) {
  let parsed: { notes: ImportedNote[]; images: ArchiveImage[] };
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    parsed = zip ? await importZip(bytes) : { notes: parseStandardNotes(new TextDecoder().decode(bytes)), images: [] };
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Could not read the file.");
    return;
  }
  try {
    const n = await importNotes(parsed.notes, parsed.images);
    toast(n === 1 ? "Imported 1 note." : `Imported ${n} notes.`);
  } catch {
    toast.error("Could not save the notes. Try again.");
  }
}
