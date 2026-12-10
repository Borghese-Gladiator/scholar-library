import { describe, expect, it } from "vitest";
import { hasUrgent, parseTasks } from "../shared/tasks";

describe("parseTasks", () => {
  it.each([
    ["- [ ] Call bank !1", { text: "Call bank", done: false, priority: 1 }],
    ["* [x] Done !2", { text: "Done", done: true, priority: 2 }],
    ["1. [ ] Ordered !3", { text: "Ordered", done: false, priority: 3 }],
    ["  + [X] !1 first", { text: "first", done: true, priority: 1 }],
    ["- [ ] Mid !2 line", { text: "Mid line", done: false, priority: 2 }],
    ["- [ ] No mark", { text: "No mark", done: false, priority: null }],
    ["- [ ] Issue !1234", { text: "Issue !1234", done: false, priority: null }],
    ["- [ ] Wow!1", { text: "Wow!1", done: false, priority: null }],
    ["- [ ] Mail a!1@b.com", { text: "Mail a!1@b.com", done: false, priority: null }],
  ])("parses %j", (line, want) => {
    expect(parseTasks(line)).toEqual([{ line: 0, ...want }]);
  });

  it.each([["Plain line !1"], ["- plain item !1"], ["```\n- [ ] In code !1\n```"], ["~~~\n- [ ] In code !1\n~~~"]])(
    "finds no task in %j",
    (body) => {
      expect(parseTasks(body)).toEqual([]);
    },
  );

  it("gives the 0-based line, also after a fence", () => {
    const body = "# Errands\n```\ncode\n```\n- [ ] Call bank !1\n\n- [x] Buy milk";
    expect(parseTasks(body).map((t) => t.line)).toEqual([4, 6]);
  });
});

describe("hasUrgent", () => {
  it.each([
    ["- [ ] Pay !1", true],
    ["- [x] Pay !1", false],
    ["- [ ] Pay !2", false],
    ["- [ ] Pay", false],
  ])("%j is %s", (body, want) => {
    expect(hasUrgent(parseTasks(body))).toBe(want);
  });
});
