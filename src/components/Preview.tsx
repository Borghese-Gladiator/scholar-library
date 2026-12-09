import { useEffect, useMemo, useRef } from "react";
import { renderMarkdown } from "@/lib/markdown";
import { imageUrl } from "@/lib/images";

export function Preview({ body, onToggleTask }: { body: string; onToggleTask?: (line: number) => void }) {
  const html = useMemo(() => renderMarkdown(body), [body]);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let live = true;
    root.querySelectorAll<HTMLImageElement>("img[data-sl-hash]").forEach((img) => {
      const hash = img.dataset.slHash!;
      img.classList.add("sl-img-loading");
      void imageUrl(hash).then((url) => {
        if (!live) return;
        if (url) {
          img.src = url;
          img.classList.remove("sl-img-loading");
        } else {
          img.alt = "Image loading";
        }
      });
    });
    root.querySelectorAll<HTMLInputElement>("input[type=checkbox]").forEach((box) => {
      box.disabled = !onToggleTask;
    });
    return () => {
      live = false;
    };
  }, [html, onToggleTask]);

  return (
    <div
      ref={ref}
      className="sl-prose max-w-prose px-0 pb-24 pt-2"
      onClick={(e) => {
        const t = e.target as HTMLElement;
        if (t instanceof HTMLInputElement && t.dataset.line && onToggleTask) {
          e.preventDefault();
          onToggleTask(Number(t.dataset.line));
        }
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
