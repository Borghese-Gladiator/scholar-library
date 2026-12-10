import { describe, expect, it } from "vitest";
import { listPreview, listTitle } from "../shared/note";
import { linkOnPaste, sniffImageType, toggleTask } from "../shared/text";

describe("titles", () => {
  it("uses the title field when set", () => {
    expect(listTitle("Plan", "body line", "field")).toBe("Plan");
  });
  it("falls back to the first body line, with markdown marks removed", () => {
    expect(listTitle("", "\n\n## Heading *one*\nmore", "field")).toBe("Heading one");
  });
  it("shows Untitled for an empty note", () => {
    expect(listTitle("", "  \n ", "field")).toBe("Untitled");
  });
  it("skips lines of dashes", () => {
    expect(listTitle("", "-----\n\n- cook: dinner", "field")).toBe("cook: dinner");
  });
  it("ignores the title field when the source is first line", () => {
    expect(listTitle("Plan", "from body", "firstLine")).toBe("from body");
  });
  it("starts the preview after the first line when the title comes from the body", () => {
    expect(listPreview("", "first\nsecond\nthird", "field")).toBe("second third");
    expect(listPreview("T", "first\nsecond", "field")).toBe("first second");
  });
});

describe("paste and markdown helpers", () => {
  it("makes a markdown link from a URL over a selection", () => {
    expect(linkOnPaste("docs", "https://example.com/a")).toBe("[docs](https://example.com/a)");
  });
  it("makes no link without a selection or for plain text", () => {
    expect(linkOnPaste("", "https://example.com")).toBeNull();
    expect(linkOnPaste("docs", "not a url")).toBeNull();
    expect(linkOnPaste("two\nlines", "https://example.com")).toBeNull();
  });
  it("toggles a task box in the text", () => {
    expect(toggleTask("a\n- [ ] task", 1)).toBe("a\n- [x] task");
    expect(toggleTask("- [x] task", 0)).toBe("- [ ] task");
    expect(toggleTask("plain", 0)).toBeNull();
  });
  it("detects image types from bytes, not names", () => {
    expect(sniffImageType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0]))).toBe("image/png");
    expect(sniffImageType(new TextEncoder().encode("<svg xmlns='x'></svg>"))).toBeNull();
  });
});
