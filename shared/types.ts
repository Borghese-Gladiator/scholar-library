export type Kind = "create" | "doc" | "flag";

export const FLAGS = ["pinned", "archived", "trashed", "purged", "shared"] as const;
export type FlagName = (typeof FLAGS)[number];

export interface Change {
  id: string;
  noteId: string;
  kind: Kind;
  payload: string;
  deviceId: string;
  hlc: string;
  ownerId?: string;
  seq?: number;
}

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;
