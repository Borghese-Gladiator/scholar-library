import { useEffect, useRef } from "react";
import * as Y from "yjs";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { defaultKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownKeymap, markdownLanguage } from "@codemirror/lang-markdown";
import { syntaxHighlighting } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { classHighlighter } from "@lezer/highlight";
import { yCollab, yUndoManagerKeymap } from "y-codemirror.next";
import { toast } from "sonner";
import { imageRef, linkOnPaste } from "../../shared/text";
import { saveImage } from "@/lib/images";
import { htmlToMarkdown } from "@/lib/paste";

const theme = EditorView.theme({
  "&": { height: "100%", backgroundColor: "transparent", color: "var(--foreground)", fontSize: "14px" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.65", padding: "8px 0 96px" },
  ".cm-content": { caretColor: "var(--primary)", padding: "0" },
  ".cm-line": { padding: "0" },
  ".cm-placeholder": { color: "var(--muted-foreground)" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": { backgroundColor: "var(--accent) !important" },
  ".cm-cursor": { borderLeftColor: "var(--primary)" },
});

async function insertImages(view: EditorView, files: File[]) {
  for (const f of files) {
    const r = await saveImage(f);
    if (!r.ok) {
      toast.error(r.error);
      continue;
    }
    const at = view.state.selection.main.head;
    const ref = imageRef(r.hash);
    view.dispatch({ changes: { from: at, insert: `${ref}\n` }, selection: { anchor: at + ref.length + 1 } });
  }
}

const imageFiles = (dt: DataTransfer | null) => [...(dt?.files ?? [])].filter((f) => f.type.startsWith("image/"));

export function Editor({ text, cursorLine }: { text: Y.Text; cursorLine?: number }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: text.toString(),
        extensions: [
          keymap.of([...yUndoManagerKeymap, ...markdownKeymap, ...defaultKeymap, indentWithTab]),
          markdown({ base: markdownLanguage, codeLanguages: languages }),
          syntaxHighlighting(classHighlighter),
          EditorView.lineWrapping,
          placeholder("Start typing…"),
          theme,
          yCollab(text, null),
          EditorView.contentAttributes.of({ "aria-label": "Note body", spellcheck: "true" }),
          EditorView.domEventHandlers({
            paste(e, v) {
              const files = imageFiles(e.clipboardData);
              if (files.length) {
                e.preventDefault();
                void insertImages(v, files);
                return true;
              }
              const plain = e.clipboardData?.getData("text/plain");
              if (plain == null) return false;
              e.preventDefault();
              const sel = v.state.selection.main;
              const clean = plain.replace(/\r\n?/g, "\n");
              const insert =
                linkOnPaste(v.state.sliceDoc(sel.from, sel.to), clean) ??
                htmlToMarkdown(e.clipboardData?.getData("text/html") ?? "") ??
                clean;
              v.dispatch({
                changes: { from: sel.from, to: sel.to, insert },
                selection: { anchor: sel.from + insert.length },
                userEvent: "input.paste",
              });
              return true;
            },
            drop(e, v) {
              const files = imageFiles(e.dataTransfer);
              if (!files.length) return false;
              e.preventDefault();
              void insertImages(v, files);
              return true;
            },
          }),
        ],
      }),
    });
    if (cursorLine != null) {
      const line = view.state.doc.line(Math.min(cursorLine + 1, view.state.doc.lines));
      view.dispatch({ selection: { anchor: line.to }, scrollIntoView: true });
      view.focus();
    }
    return () => view.destroy();
  }, [text]);

  return <div ref={host} className="h-full min-h-0 flex-1 overflow-hidden" />;
}
