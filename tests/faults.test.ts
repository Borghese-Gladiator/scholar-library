import { describe, expect, it } from "vitest";
import { build, Device, makeServer } from "./helpers";
import type { Change } from "../shared/types";

describe("faults", () => {
  it("keeps one copy of each record when the network drops at random points", async () => {
    const s = await makeServer();
    const a = s.api(await s.loginAs("a@x.io"));
    const d = new Device("A", "n1");
    for (let i = 0; i < 20; i++) d.setBody(`line ${i}\n`.repeat(i + 1));
    const all = d.take();
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

    const acked = new Set<string>();
    for (let round = 0; round < 40 && acked.size < all.length; round++) {
      const batch = all.filter((c) => !acked.has(c.id)).slice(0, 5);
      const res = await a.post(batch);
      if (rnd() < 0.5) continue;
      for (const id of res.accepted) acked.add(id);
    }
    const server = (await a.pull()).changes as Change[];
    expect(server.length).toBe(all.length);
    expect(new Set(server.map((c) => c.id)).size).toBe(all.length);
    expect(build("n1", server).body).toBe(build("n1", all).body);
  });

  it("converges for two devices that sync in random order", async () => {
    const s = await makeServer();
    const a = s.api(await s.loginAs("a@x.io"));
    const A = new Device("A", "n1");
    const B = new Device("B", "n1");
    A.setBody("base");
    const seed = A.take();
    B.receive(seed);
    await a.post(seed);
    for (let i = 0; i < 10; i++) {
      A.setBody(A.doc.getText("body").toString() + ` a${i}`);
      B.setBody(B.doc.getText("body").toString() + ` b${i}`);
    }
    const outs = [...A.take(), ...B.take()].sort(() => Math.random() - 0.5);
    for (let i = 0; i < outs.length; i += 4) await a.post(outs.slice(i, i + 4));
    const body = build("n1", (await a.pull()).changes).body;
    for (let i = 0; i < 10; i++) {
      expect(body).toContain(`a${i}`);
      expect(body).toContain(`b${i}`);
    }
  });
});
