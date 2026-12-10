import DOMPurify from "dompurify";
import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";
import { isOverdue, parseTask, repeatText, stripTokens } from "../../shared/tasks";

const md = new MarkdownIt({ html: false, linkify: true, breaks: true }).use(footnote);

const defaultImage = md.renderer.rules.image!;
md.renderer.rules.image = (tokens, i, opts, env, self) => {
  const src = tokens[i].attrGet("src") ?? "";
  const m = /^folio:\/\/sha256-([0-9a-f]{64})$/.exec(String(src));
  if (!m) return "";
  tokens[i].attrSet("src", "");
  tokens[i].attrSet("data-sl-hash", m[1]);
  tokens[i].attrSet("alt", tokens[i].content || "image");
  return defaultImage(tokens, i, opts, env, self);
};

const defaultLinkOpen = md.renderer.rules.link_open ?? ((t, i, o, _e, s) => s.renderToken(t, i, o));
md.renderer.rules.link_open = (tokens, i, opts, env, self) => {
  tokens[i].attrSet("target", "_blank");
  tokens[i].attrSet("rel", "noopener noreferrer");
  return defaultLinkOpen(tokens, i, opts, env, self);
};

md.core.ruler.push("tasks", (state) => {
  const t = state.tokens;
  for (let i = 0; i < t.length; i++) {
    if (t[i].type !== "inline" || !t[i - 1] || t[i - 1].type !== "paragraph_open") continue;
    const m = /^\[([ xX])\]\s/.exec(t[i].content);
    if (!m || !t[i].map) continue;
    const kids = t[i].children;
    const first = kids?.[0];
    if (!kids || !first || first.type !== "text") continue;
    first.content = first.content.slice(m[0].length);
    const end = kids.findIndex((k) => k.type === "softbreak" || k.type === "hardbreak");
    const head = end < 0 ? kids.length : end;
    const task = parseTask("- " + t[i].content.split("\n")[0])!;
    for (const k of kids.slice(0, head)) if (k.type === "text") k.content = stripTokens(k.content);
    const chips = new state.Token("html_inline", "", 0);
    chips.content = [
      task.date && chip(task.time ? `${task.date} ${task.time}` : task.date, isOverdue(task) ? "sl-chip sl-chip-overdue" : "sl-chip"),
      task.repeat && chip(repeatText(task.repeat)),
      task.priority && chip(`P${task.priority}`, `sl-chip sl-pri sl-pri-${task.priority}`),
      ...task.labels.map((l) => chip(`#${l}`)),
    ]
      .filter(Boolean)
      .join("");
    kids.splice(head, 0, chips);
    const box = new state.Token("html_inline", "", 0);
    box.content = `<input type="checkbox" data-line="${t[i].map?.[0] ?? 0}" ${m[1] === " " ? "" : "checked"} />`;
    kids.unshift(box);
  }
});

const chip = (s: string, cls = "sl-chip") => `<span class="${cls}">${md.utils.escapeHtml(s)}</span>`;

export function renderMarkdown(src: string): string {
  const html = md.render(src);
  return DOMPurify.sanitize(html, {
    ADD_ATTR: ["data-sl-hash", "data-line", "target"],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
    FORBID_TAGS: ["style", "form"],
  });
}
