// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { compareTasks, hasUrgent, isOverdue, parseTask, parseTasks } from "../shared/tasks";
import { completeTask, datesIn } from "../shared/text";
import { renderMarkdown } from "../src/lib/markdown";

describe("parseTask", () => {
  it("reads the full example line", () => {
    expect(parseTask("- [ ] Pay rent @2026-12-15 09:00 every month !1 #home")).toEqual({
      line: 0,
      text: "Pay rent",
      done: false,
      date: "2026-12-15",
      time: "09:00",
      repeat: { every: 1, unit: "month" },
      priority: 1,
      labels: ["home"],
    });
  });

  it.each([
    ["- [ ] a @2026-12-15", { date: "2026-12-15", time: null, text: "a" }],
    ["- [ ] a @2026-12-15 09:00", { date: "2026-12-15", time: "09:00" }],
    ["- [ ] a @2026-12-15 every 2 weeks", { repeat: { every: 2, unit: "week" } }],
    ["- [ ] a @2026-12-15 every weekday", { repeat: { every: 1, unit: "weekday" } }],
    ["- [ ] a !2", { priority: 2, text: "a" }],
    ["- [ ] a !4", { priority: null, text: "a !4" }],
    ["- [ ] a #home #work", { labels: ["home", "work"], text: "a" }],
    ["- [ ] fix #12", { labels: [], text: "fix #12" }],
    ["- [x] Mail bob@example.com every day", { done: true, date: null, repeat: null, text: "Mail bob@example.com every day" }],
    ["- [ ] Walk every day @2026-12-15", { repeat: null, text: "Walk every day" }],
    ["* [ ] a", { text: "a" }],
    ["1. [X] a", { done: true }],
  ])("%s", (line, want) => {
    expect(parseTask(line)).toMatchObject(want);
  });

  it("skips lines that are not tasks", () => {
    expect(parseTask("plain @2026-12-15")).toBeNull();
    expect(parseTasks("# T\n- [ ] a\ntext\n  - [x] b").map((t) => [t.line, t.text])).toEqual([
      [1, "a"],
      [3, "b"],
    ]);
  });

  it("sorts by date, then priority, then time with no time last", () => {
    const lines = [
      "- [ ] Low @2026-12-09 08:00",
      "- [ ] Mid late @2026-12-09 11:00 !2",
      "- [ ] None",
      "- [ ] High @2026-12-09 !1",
      "- [ ] Mid none @2026-12-09 !2",
      "- [ ] Mid early @2026-12-09 09:00 !2",
      "- [ ] Late @2026-12-08",
    ];
    expect(parseTasks(lines.join("\n")).sort(compareTasks).map((t) => t.text)).toEqual([
      "Late",
      "High",
      "Mid early",
      "Mid late",
      "Mid none",
      "Low",
      "None",
    ]);
  });

  it("marks a past date as overdue", () => {
    const t = parseTask("- [ ] a @2026-12-09 09:00")!;
    expect(isOverdue(t, "2026-12-09 10:00")).toBe(true);
    expect(isOverdue(t, "2026-12-09 08:00")).toBe(false);
    expect(isOverdue(parseTask("- [ ] a @2026-12-09")!, "2026-12-09 23:00")).toBe(false);
  });
});

describe("completeTask", () => {
  it.each([
    ["@2026-12-07 every day", "2026-12-09", "@2026-12-10 every day"],
    ["@2026-12-07 every week", "2026-12-09", "@2026-12-14 every week"],
    ["@2026-12-09 every 2 weeks", "2026-12-09", "@2026-12-23 every 2 weeks"],
    ["@2026-01-31 every month", "2026-01-31", "@2026-02-28 every month"],
    ["@2028-02-29 every year", "2028-02-29", "@2029-02-28 every year"],
    ["@2026-12-11 every weekday", "2026-12-11", "@2026-12-14 every weekday"],
    ["@2026-12-07 09:00 every day !1", "2026-12-09", "@2026-12-10 09:00 every day !1"],
  ])("%s on %s", (rule, today, want) => {
    expect(completeTask(`x\n- [ ] Pay ${rule}`, 1, today)).toBe(`x\n- [ ] Pay ${want}`);
  });

  it("ticks a task with no repeat rule", () => {
    expect(completeTask("- [ ] Pay @2026-12-07", 0, "2026-12-09")).toBe("- [x] Pay @2026-12-07");
    expect(completeTask("- [x] Pay @2026-12-07 every day", 0, "2026-12-09")).toBe("- [ ] Pay @2026-12-07 every day");
  });
});

describe("datesIn", () => {
  it.each([
    ["@2027-01-01 every week", ["2027-01-01", "2027-01-08", "2027-01-15", "2027-01-22", "2027-01-29"]],
    ["@2026-12-28 every week", ["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"]],
    ["@2026-11-30 every month", ["2027-01-30"]],
    ["@2027-01-20 every 2 weeks", ["2027-01-20"]],
    ["@2027-01-15", ["2027-01-15"]],
    ["@2027-02-01 every day", []],
    ["@2026-12-15", []],
  ])("%s in January 2027", (rule, want) => {
    expect(datesIn(parseTask(`- [ ] a ${rule}`)!, "2027-01-01", "2027-01-31")).toEqual(want);
  });

  it("skips a done task", () => {
    expect(datesIn(parseTask("- [x] a @2027-01-15")!, "2027-01-01", "2027-01-31")).toEqual([]);
  });
});

it("renders chips after the task text", () => {
  const root = document.createElement("div");
  root.innerHTML = renderMarkdown("- [ ] Pay rent @2030-12-15 09:00 every month !1 #home\n- [ ] Old @2020-01-01");
  const [rent, old] = root.querySelectorAll("li");
  expect([...rent.querySelectorAll(".sl-chip")].map((c) => c.textContent)).toEqual(["2030-12-15 09:00", "every month", "P1", "#home"]);
  expect(rent.querySelector(".sl-chip")!.previousSibling!.textContent).toBe("Pay rent");
  expect(rent.querySelector(".sl-chip-overdue")).toBeNull();
  expect(old.querySelector(".sl-chip-overdue")?.textContent).toBe("2020-01-01");
});

describe("parseTasks priority marks", () => {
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
    expect(parseTasks(line)).toMatchObject([{ line: 0, ...want }]);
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
