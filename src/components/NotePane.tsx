import { useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  CalendarPlus,
  Copy,
  Eye,
  History as HistoryIcon,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Share2,
  Trash2,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { EditorView } from "@codemirror/view";
import { completeTask } from "../../shared/text";
import { localNow } from "../../shared/tasks";
import { store } from "@/lib/store";
import { ago, focusTitleFor, useStoreVersion, useYText } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Editor } from "@/components/Editor";
import { Preview } from "@/components/Preview";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function NotePane({
  id,
  onBack,
  onHistory,
  onAfter,
  onConfirmPurge,
  titleFromBody,
  cursorLine,
}: {
  id: string;
  cursorLine?: number;
  onBack: () => void;
  onHistory: () => void;
  onAfter: () => void;
  onConfirmPurge: () => void;
  titleFromBody: boolean;
}) {
  useStoreVersion();
  const v = store.viewById(id);
  const [preview, setPreview] = useState(false);
  const [dating, setDating] = useState(false);
  const added = useRef("");
  const titleText = store.text(id, "title");
  const bodyText = store.text(id, "body");
  const title = useYText(titleText);
  const body = useYText(bodyText);

  if (!v || !bodyText || !titleText) return null;
  const editable = v.mine && !v.trashed;
  const showPreview = preview || !editable;

  const editorView = () => {
    const el = document.querySelector<HTMLElement>(".cm-editor");
    return el && EditorView.findFromDOM(el);
  };

  const duplicate = () => {
    const nid = store.createNote({ title: v.title, body: v.body });
    toast.success("Copied to your notes.");
    return nid;
  };

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="note-pane">
      <header className="flex h-10 shrink-0 items-center gap-1 border-b px-3">
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Back to list" onClick={onBack}>
          <ArrowLeft className="size-4" strokeWidth={1.5} />
        </Button>
        <span className="flex-1 truncate text-xs text-muted-foreground">
          {!v.mine ? `${store.ownerName(v)} · updated ${ago(v.editedAt)} · read only` : v.trashed ? "In Trash" : v.archived ? "Archived" : ""}
        </span>

        {v.mine && !v.trashed && (
          <Button
            variant={v.pinned ? "secondary" : "ghost"}
            size="icon"
            aria-label={v.pinned ? "Unpin note" : "Pin note"}
            aria-pressed={v.pinned}
            onClick={() => store.setFlag(id, "pinned", !v.pinned)}
          >
            {v.pinned ? <PinOff className="size-4" strokeWidth={1.5} /> : <Pin className="size-4" strokeWidth={1.5} />}
          </Button>
        )}

        {v.mine && !v.trashed && (
          <Button
            variant={v.shared ? "secondary" : "ghost"}
            size="icon"
            aria-label={v.shared ? "Stop sharing" : "Share note"}
            aria-pressed={v.shared}
            onClick={() => {
              store.setFlag(id, "shared", !v.shared);
              toast(v.shared ? "Sharing is off." : "The other user can now read this note.");
            }}
          >
            <Share2 className="size-4" strokeWidth={1.5} />
          </Button>
        )}

        {editable && !preview && dating && (
          <input
            type="datetime-local"
            aria-label="Due date"
            className="h-8 rounded-md border bg-transparent px-2 text-xs"
            autoFocus
            onKeyDown={(e) => {
              if (e.key !== "Enter" && e.key !== "Escape") return;
              e.preventDefault();
              setDating(false);
              editorView()?.focus();
            }}
            onChange={(e) => {
              const view = editorView();
              if (!view) return;
              const line = view.state.doc.lineAt(view.state.selection.main.head);
              const token = e.target.value ? ` @${e.target.value.replace("T", " ")}` : "";
              const from = added.current && line.text.endsWith(added.current) ? line.to - added.current.length : line.to;
              view.dispatch({ changes: { from, to: line.to, insert: token }, selection: { anchor: from + token.length } });
              added.current = token;
            }}
          />
        )}

        {editable && !preview && (
          <Button
            variant={dating ? "secondary" : "ghost"}
            size="icon"
            aria-label="Add date"
            title="Add date"
            aria-pressed={dating}
            onClick={() => {
              added.current = "";
              setDating((d) => !d);
            }}
          >
            <CalendarPlus className="size-4" strokeWidth={1.5} />
          </Button>
        )}

        {editable && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={preview ? "Edit" : "Preview"}
            title={preview ? "Edit" : "Preview"}
            onClick={() => setPreview((p) => !p)}
          >
            {preview ? <Pencil className="size-4" strokeWidth={1.5} /> : <Eye className="size-4" strokeWidth={1.5} />}
          </Button>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="More actions">
              <MoreHorizontal className="size-4" strokeWidth={1.5} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onSelect={() => {
                void navigator.clipboard.writeText(v.body).then(() => toast.success("Copied as markdown."));
              }}
            >
              <Copy className="size-4" strokeWidth={1.5} /> Copy note as markdown
            </DropdownMenuItem>
            {!v.mine && (
              <DropdownMenuItem
                onSelect={() => {
                  duplicate();
                  onAfter();
                }}
              >
                <Copy className="size-4" strokeWidth={1.5} /> Duplicate to my notes
              </DropdownMenuItem>
            )}
            {v.mine && (
              <DropdownMenuItem onSelect={onHistory}>
                <HistoryIcon className="size-4" strokeWidth={1.5} /> History
              </DropdownMenuItem>
            )}
            {v.mine && !v.trashed && <DropdownMenuSeparator />}
            {v.mine && !v.trashed && (
              <DropdownMenuItem
                onSelect={() => {
                  store.setFlag(id, "archived", !v.archived);
                  onAfter();
                }}
              >
                {v.archived ? <ArchiveRestore className="size-4" strokeWidth={1.5} /> : <Archive className="size-4" strokeWidth={1.5} />}
                {v.archived ? "Unarchive" : "Archive"}
              </DropdownMenuItem>
            )}
            {v.mine && !v.trashed && (
              <DropdownMenuItem
                onSelect={() => {
                  store.setFlag(id, "trashed", true);
                  onAfter();
                }}
              >
                <Trash2 className="size-4" strokeWidth={1.5} /> Move to Trash
              </DropdownMenuItem>
            )}
            {v.mine && v.trashed && (
              <DropdownMenuItem
                onSelect={() => {
                  store.setFlag(id, "trashed", false);
                  onAfter();
                }}
              >
                <Undo2 className="size-4" strokeWidth={1.5} /> Restore
              </DropdownMenuItem>
            )}
            {v.mine && v.trashed && (
              <DropdownMenuItem variant="destructive" onSelect={onConfirmPurge}>
                <Trash2 className="size-4" strokeWidth={1.5} /> Delete for good
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <div className="flex min-h-0 flex-1 flex-col px-4 pt-3 md:px-8">
        {!titleFromBody && (
          <input
            ref={(el) => {
              if (el && focusTitleFor.id === id) {
                focusTitleFor.id = null;
                el.focus();
              }
            }}
            aria-label="Note title"
            placeholder="Title"
            readOnly={!editable}
            className="w-full shrink-0 bg-transparent pb-1 text-lg font-semibold outline-none placeholder:text-muted-foreground"
            value={title}
            data-testid="title-input"
            onChange={(e) => store.setText(id, "title", e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                document.querySelector<HTMLElement>(".cm-content")?.focus();
              }
            }}
          />
        )}
        {showPreview ? (
          <div className="min-h-0 flex-1 overflow-y-auto" data-testid="preview">
            <Preview
              body={body}
              onToggleTask={
                editable
                  ? (line) => {
                      const next = completeTask(body, line, localNow().slice(0, 10));
                      if (next != null) store.setText(id, "body", next);
                    }
                  : undefined
              }
            />
          </div>
        ) : (
          <Editor key={id} text={bodyText} cursorLine={cursorLine} />
        )}
      </div>
    </div>
  );
}
