import * as Y from "yjs";
import { hlcWall } from "./hlc";
import { fromB64 } from "./text";

export interface Snapshot {
  at: number;
  title: string;
  body: string;
}

const GAP = 120_000;

export function snapshots(rows: { hlc: string; payload: string }[]): Snapshot[] {
  const sorted = [...rows].sort((a, b) => (a.hlc < b.hlc ? -1 : 1));
  const doc = new Y.Doc();
  const title = doc.getText("title");
  const body = doc.getText("body");
  const out: Snapshot[] = [];
  let last: Snapshot | null = null;
  for (const r of sorted) {
    const at = hlcWall(r.hlc);
    if (last && at - last.at > GAP) out.push(last);
    Y.applyUpdate(doc, fromB64(r.payload));
    last = { at, title: title.toString(), body: body.toString() };
  }
  if (last) out.push(last);
  return out.reverse();
}
