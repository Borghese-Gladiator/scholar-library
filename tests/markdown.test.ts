// @vitest-environment jsdom
import { expect, it } from "vitest";
import { renderMarkdown } from "../src/lib/markdown";

const note = [
  "| A | B |",
  "| --- | --- |",
  "| 1 | 2 |",
  "",
  "```js",
  "const total = 1",
  "```",
  "",
  "See this[^1]",
  "",
  "- [ ] parent",
  "  - [x] child",
  "",
  "[^1]: The source.",
].join("\n");

it("renders a table, a code block, a footnote and a nested task list", () => {
  const root = document.createElement("div");
  root.innerHTML = renderMarkdown(note);

  expect([...root.querySelectorAll("table td")].map((td) => td.textContent)).toEqual(["1", "2"]);

  const code = root.querySelector("pre > code.language-js");
  expect(code?.textContent).toBe("const total = 1\n");

  const ref = root.querySelector<HTMLAnchorElement>("sup a");
  expect(ref?.getAttribute("href")).toMatch(/^#fn/);
  const item = root.querySelector(ref!.getAttribute("href")!);
  expect(item?.closest("section.footnotes")).not.toBeNull();
  expect(item?.textContent).toContain("The source.");
  expect([...root.querySelectorAll("a")].some((a) => a.getAttribute("href") === "The source.")).toBe(false);

  const child = root.querySelector("li li input[type=checkbox]");
  expect(child?.hasAttribute("checked")).toBe(true);
  expect(child?.closest("li")?.textContent?.trim()).toBe("child");
  expect(root.querySelector("ul > li > input[type=checkbox]:not([checked])")).not.toBeNull();
});
