import Dexie, { type Table } from "dexie";
import type { Change } from "../../shared/types";

export interface LogRow extends Change {
  synced: 0 | 1 | 2;
}

export interface DraftRow {
  key: string;
  noteId: string;
  payload: string;
  hlc: string;
}

export interface BlobRow {
  hash: string;
  type: string;
  data: Blob;
  uploaded: 0 | 1;
}

export interface MetaRow {
  key: string;
  value: unknown;
}

export class LibraryDb extends Dexie {
  log!: Table<LogRow, string>;
  drafts!: Table<DraftRow, string>;
  blobs!: Table<BlobRow, string>;
  meta!: Table<MetaRow, string>;

  constructor(userId: string) {
    super(`folio-${userId}`);
    this.version(1).stores({
      log: "id, noteId, synced",
      drafts: "key",
      blobs: "hash, uploaded",
      meta: "key",
    });
  }
}

export const toChange = ({ synced: _s, ...c }: LogRow): Change => c;
