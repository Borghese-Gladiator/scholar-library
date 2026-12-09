import TurndownService from "turndown";

const FORMAT = /<(h[1-6]|strong|b|em|i|ul|ol|li|blockquote|pre|code)[\s>]|<a\s[^>]*\bhref=/i;

const service = new TurndownService({
  headingStyle: "atx",
  bulletListMarker: "-",
  codeBlockStyle: "fenced",
  emDelimiter: "_",
  strongDelimiter: "**",
});
service.addRule("drop", { filter: ["img", "script", "style"], replacement: () => "" });
service.addRule("listItem", {
  filter: "li",
  replacement(content, node, options) {
    const parent = node.parentNode as HTMLElement;
    const index = Array.prototype.indexOf.call(parent.children, node);
    const prefix =
      parent.nodeName === "OL" ? `${Number(parent.getAttribute("start") || 1) + index}. ` : `${options.bulletListMarker} `;
    const body = content
      .replace(/^\n+/, "")
      .replace(/\n+$/, "\n")
      .replace(/\n/g, `\n${" ".repeat(prefix.length)}`);
    return prefix + body + (node.nextSibling ? "\n" : "");
  },
});

export function htmlToMarkdown(html: string): string | null {
  return FORMAT.test(html) ? service.turndown(html) : null;
}
