import { describe, expect, it } from "vitest";
import { Device, build } from "./helpers";

const shuffle = <T,>(a: T[], seed: number) => {
  const r = [...a];
  let s = seed;
  for (let i = r.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const j = s % (i + 1);
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
};

describe("text merge", () => {
  it("keeps both edits on different lines", () => {
    const base = new Device("base", "n1");
    base.setBody("one\ntwo\nthree");
    const A = new Device("A", "n1");
    const B = new Device("B", "n1");
    const seed = base.take();
    A.receive(seed);
    B.receive(seed);
    A.setBody("ONE\ntwo\nthree");
    B.setBody("one\ntwo\nTHREE");
    const a = A.take();
    const b = B.take();
    const v = build("n1", [...seed, ...a, ...b]);
    expect(v.body).toBe("ONE\ntwo\nTHREE");
  });

  it("keeps the text of both edits on the same line", () => {
    const base = new Device("base", "n1");
    base.setBody("hello");
    const seed = base.take();
    const A = new Device("A", "n1");
    const B = new Device("B", "n1");
    A.receive(seed);
    B.receive(seed);
    A.setBody("hello big");
    B.setBody("hello small");
    const v = build("n1", [...seed, ...A.take(), ...B.take()]);
    expect(v.body).toContain("big");
    expect(v.body).toContain("small");
    expect(v.body).toContain("hello");
  });

  it("keeps both edits of the same title", () => {
    const A = new Device("A", "n1");
    const B = new Device("B", "n1");
    A.setTitle("Plans");
    B.setTitle("Notes");
    const v = build("n1", [...A.take(), ...B.take()]);
    expect(v.title).toContain("Plans");
    expect(v.title).toContain("Notes");
  });

  it("gives the same note for any record order", () => {
    const base = new Device("base", "n1");
    base.setBody("a b c d e");
    const seed = base.take();
    const devs = ["A", "B", "C"].map((n) => {
      const d = new Device(n, "n1");
      d.receive(seed);
      return d;
    });
    devs[0].setBody("a X b c d e");
    devs[1].setBody("a b c Y d e");
    devs[2].setBody("a b c d e Z");
    devs[0].setBody("a X b c d e!");
    const all = [...seed, ...devs.flatMap((d) => d.take())];
    const first = build("n1", all).body;
    for (let i = 1; i <= 8; i++) expect(build("n1", shuffle(all, i)).body).toBe(first);
    for (const ch of ["X", "Y", "Z", "!"]) expect(first).toContain(ch);
  });

  it("is safe to apply the same record twice", () => {
    const A = new Device("A", "n1");
    A.setBody("once");
    const cs = A.take();
    expect(build("n1", [...cs, ...cs]).body).toBe("once");
  });
});

describe("flags", () => {
  it("lets a text edit on B survive a trash on A when the edit is newer", () => {
    const A = new Device("A", "n1");
    const B = new Device("B", "n1");
    A.setBody("x");
    const seed = A.take();
    B.receive(seed);
    A.flag("trashed", true, 2_000_000_000_000);
    B.hlc.wall = 2_000_000_000_001;
    B.setBody("x edited");
    const v = build("n1", [...seed, ...A.take(), ...B.take()]);
    expect(v.trashed).toBe(false);
    expect(v.body).toBe("x edited");
  });

  it("keeps a note trashed when the trash is newer than the last edit", () => {
    const A = new Device("A", "n1");
    A.setBody("x");
    A.flag("trashed", true, Date.now() + 1000);
    expect(build("n1", A.take()).trashed).toBe(true);
  });

  it("restores a note when trashed is later set to false", () => {
    const A = new Device("A", "n1");
    A.setBody("x");
    A.flag("trashed", true, 1_900_000_000_000);
    A.flag("trashed", false, 1_900_000_000_100);
    expect(build("n1", A.take()).trashed).toBe(false);
  });

  it("keeps a note archived after a newer edit", () => {
    const A = new Device("A", "n1");
    const B = new Device("B", "n1");
    A.flag("archived", true, 1_900_000_000_000);
    B.hlc.wall = 1_900_000_000_500;
    B.setBody("later");
    const v = build("n1", [...A.take(), ...B.take()]);
    expect(v.archived).toBe(true);
    expect(v.body).toBe("later");
  });

  it("restores a purged note after a newer edit", () => {
    const A = new Device("A", "n1");
    const B = new Device("B", "n1");
    A.flag("trashed", true, 1_900_000_000_000);
    A.flag("purged", true, 1_900_000_000_001);
    B.hlc.wall = 1_900_000_000_900;
    B.setBody("back");
    const v = build("n1", [...A.take(), ...B.take()]);
    expect(v.purged).toBe(false);
    expect(v.trashed).toBe(false);
  });

  it("keeps a pin on A and an edit on B", () => {
    const A = new Device("A", "n1");
    const B = new Device("B", "n1");
    A.flag("pinned", true);
    B.setBody("text");
    const v = build("n1", [...A.take(), ...B.take()]);
    expect(v.pinned).toBe(true);
    expect(v.body).toBe("text");
  });

  it("uses the latest change when two devices set the same flag", () => {
    const A = new Device("A", "n1");
    const B = new Device("B", "n1");
    A.flag("pinned", true, 1_900_000_000_000);
    B.flag("pinned", false, 1_900_000_000_100);
    expect(build("n1", [...B.take(), ...A.take()]).pinned).toBe(false);
  });
});
