import * as Y from "yjs";
import { describe, expect, it } from "vitest";
import { snapshots } from "../shared/history";
import { fmtHlc } from "../shared/hlc";
import { applyTextDiff, toB64 } from "../shared/text";

function recorder() {
  const doc = new Y.Doc();
  const rows: { hlc: string; payload: string }[] = [];
  let wall = 0;
  doc.on("update", (u: Uint8Array) => rows.push({ hlc: fmtHlc(wall, rows.length, "dev"), payload: toB64(u) }));
  const edit = (at: number, field: "title" | "body", value: string) => {
    wall = at;
    applyTextDiff(doc.getText(field), value);
  };
  return { rows, edit };
}

describe("history snapshots", () => {
  const t0 = 1_700_000_000_000;

  it("keeps a title-only edit as its own snapshot", () => {
    const { rows, edit } = recorder();
    edit(t0, "title", "Old");
    edit(t0 + 1000, "body", "body");
    edit(t0 + 600_000, "title", "New");
    expect(snapshots([...rows].reverse())).toEqual([
      { at: t0 + 600_000, title: "New", body: "body" },
      { at: t0 + 1000, title: "Old", body: "body" },
    ]);
  });

  it("groups edits within 2 minutes into one snapshot", () => {
    const { rows, edit } = recorder();
    edit(t0, "title", "A");
    edit(t0 + 60_000, "body", "x");
    edit(t0 + 119_000, "title", "B");
    expect(snapshots(rows)).toEqual([{ at: t0 + 119_000, title: "B", body: "x" }]);
  });

  it("returns no snapshots for no rows", () => {
    expect(snapshots([])).toEqual([]);
  });
});
