import { api } from "./api";
import { sha256, sniffImageType } from "../../shared/text";
import { MAX_IMAGE_BYTES } from "../../shared/types";
import type { BlobRow } from "./db";
import { store } from "./store";

export type ImageResult = { ok: true; hash: string } | { ok: false; error: string };

export async function saveImage(file: File | Blob): Promise<ImageResult> {
  if (file.size > MAX_IMAGE_BYTES) return { ok: false, error: "Image is larger than 4 MB." };
  const buf = await file.arrayBuffer();
  const type = sniffImageType(new Uint8Array(buf));
  if (!type) return { ok: false, error: "Use a PNG, JPEG, GIF, or WebP image." };
  const hash = await sha256(buf);
  if (!(await store.db.blobs.get(hash))) {
    await store.db.blobs.put({ hash, type, data: new Blob([buf], { type }), uploaded: 0 });
  }
  store.onKick();
  return { ok: true, hash };
}

export async function uploadPending() {
  const rows = await store.db.blobs.where("uploaded").equals(0).toArray();
  for (const b of rows) {
    await api.putBlob(b.hash, b.data);
    await store.db.blobs.update(b.hash, { uploaded: 1 });
  }
}

export async function imageBlob(hash: string): Promise<BlobRow | null> {
  const row = await store.db.blobs.get(hash);
  if (row) return row;
  if (!navigator.onLine) return null;
  const blob = await api.getBlob(hash).catch(() => null);
  if (!blob) return null;
  const made: BlobRow = { hash, type: blob.type, data: blob, uploaded: 1 };
  await store.db.blobs.put(made);
  return made;
}

const urls = new Map<string, string>();
const inflight = new Map<string, Promise<string | null>>();

export function imageUrl(hash: string): Promise<string | null> {
  const hit = urls.get(hash);
  if (hit) return Promise.resolve(hit);
  let p = inflight.get(hash);
  if (!p) {
    p = (async () => {
      const row = await imageBlob(hash);
      if (!row) return null;
      const url = URL.createObjectURL(row.data);
      urls.set(hash, url);
      return url;
    })().finally(() => inflight.delete(hash));
    inflight.set(hash, p);
  }
  return p;
}
