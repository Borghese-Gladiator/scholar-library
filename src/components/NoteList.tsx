import { Fragment } from "react";
import { ArrowUpDown, Flag, ListFilter, Menu, Pin, Plus, Search } from "lucide-react";
import { listPreview, listTitle, stripMd, type NoteView } from "../../shared/note";
import { hasUrgent, type Priority } from "../../shared/tasks";
import { placeOf, store, type PriorityTask, type SearchScope, type SortKey, type ViewKind } from "@/lib/store";
import { ago, formatDate } from "@/lib/hooks";
import { updateSettings, type Settings } from "@/lib/settings";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const TITLES: Record<ViewKind, string> = {
  notes: "Notes",
  priority: "Priority",
  archived: "Archived",
  trash: "Trash",
  shared: "Shared with me",
};

const EMPTY: Record<ViewKind, string> = {
  notes: "No notes yet.",
  priority: "No priority tasks. Add !1, !2, or !3 to a task line.",
  archived: "Nothing is archived.",
  trash: "Trash is empty.",
  shared: "Nothing is shared with you.",
};

function Row({ v, kind, selected, s, onSelect }: { v: NoteView; kind: ViewKind; selected: boolean; s: Settings; onSelect: () => void }) {
  const preview = s.showPreview ? listPreview(v.title, v.body, s.titleSource) : "";
  const when = s.dateShown === "created" ? v.createdAt : v.editedAt;
  const place = placeOf(v);
  const tag = kind !== "shared" && place !== kind && place !== "notes" ? TITLES[place] : null;
  return (
    <li>
      <button
        type="button"
        data-note-id={v.id}
        aria-current={selected ? "true" : undefined}
        onClick={onSelect}
        className={cn(
          "relative flex w-full flex-col gap-0.5 border-b px-3 py-2 text-left hover:bg-accent",
          selected && "bg-accent before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-primary",
        )}
      >
        <span className="flex items-center gap-1.5">
          {v.pinned && <Pin aria-label="Pinned" className="size-3.5 shrink-0 text-primary" strokeWidth={1.5} />}
          <span className="truncate text-sm font-medium">{listTitle(v.title, v.body, s.titleSource)}</span>
          {tag && (
            <Badge variant="outline" className="ml-auto text-muted-foreground">
              {tag}
            </Badge>
          )}
        </span>
        {preview && <span className="truncate text-xs text-muted-foreground">{preview}</span>}
        {(s.showDate || !v.mine) && (
          <span className="text-xs text-muted-foreground">
            {!v.mine ? `${store.ownerName(v)} · ${ago(v.editedAt)}` : formatDate(when)}
          </span>
        )}
      </button>
    </li>
  );
}

const FLAG_COLOR: Record<Priority, string> = { 1: "text-destructive", 2: "text-warning", 3: "text-primary" };

function TaskRow({ t, selected, s, onSelect }: { t: PriorityTask; selected: boolean; s: Settings; onSelect: () => void }) {
  const text = stripMd(t.task.text) || "Untitled task";
  return (
    <li
      className={cn(
        "relative flex items-start gap-2 border-b px-3 py-2 hover:bg-accent",
        selected && "bg-accent before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-primary",
      )}
    >
      <input
        type="checkbox"
        aria-label={`Complete ${text}`}
        className="mt-1 size-3.5 shrink-0 accent-primary"
        checked={false}
        onChange={() => store.tick(t.note.id, t.task.line)}
      />
      <button type="button" data-note-id={t.note.id} onClick={onSelect} className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
        <span className="truncate text-sm">{text}</span>
        <span className="truncate text-xs text-muted-foreground">{listTitle(t.note.title, t.note.body, s.titleSource)}</span>
      </button>
    </li>
  );
}

function sectionsOf(kind: ViewKind, notes: NoteView[]): [string, NoteView[]][] {
  if (kind === "notes")
    return [
      ["Priority", notes.filter((n) => hasUrgent(n.tasks))],
      ["Pinned", notes.filter((n) => !hasUrgent(n.tasks) && n.pinned)],
      ["Notes", notes.filter((n) => !hasUrgent(n.tasks) && !n.pinned)],
    ];
  if (kind === "archived")
    return [
      ["Pinned", notes.filter((n) => n.pinned)],
      ["Notes", notes.filter((n) => !n.pinned)],
    ];
  return [["", notes]];
}

export function NoteList({
  kind,
  notes,
  tasks,
  loading,
  selectedId,
  query,
  s,
  onQuery,
  onSelect,
  onNew,
  onMenu,
}: {
  kind: ViewKind;
  notes: NoteView[];
  tasks: PriorityTask[];
  loading: boolean;
  selectedId: string | null;
  query: string;
  s: Settings;
  onQuery: (q: string) => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onMenu: () => void;
}) {
  const sections = sectionsOf(kind, notes).filter(([, list]) => list.length);
  const levels = ([1, 2, 3] as const)
    .map((p) => [p, tasks.filter((t) => t.task.priority === p)] as const)
    .filter(([, list]) => list.length);
  const empty = kind === "priority" ? tasks.length === 0 : notes.length === 0;
  const heading = (i: number) => cn("px-3 pb-1 text-xs font-medium text-muted-foreground", i ? "pt-3" : "pt-2");

  const rows = (list: NoteView[]) =>
    list.map((v) => <Row key={v.id} v={v} kind={kind} s={s} selected={v.id === selectedId} onSelect={() => onSelect(v.id)} />);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-10 shrink-0 items-center gap-1.5 border-b px-3">
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu" onClick={onMenu}>
          <Menu className="size-4" strokeWidth={1.5} />
        </Button>
        <h2 className="flex-1 truncate text-sm font-semibold">{TITLES[kind]}</h2>
        {kind !== "priority" && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Sort notes">
                <ArrowUpDown className="size-4" strokeWidth={1.5} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup value={s.sort} onValueChange={(v) => updateSettings({ sort: v as SortKey })}>
                <DropdownMenuRadioItem value="edited">Date edited</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="created">Date created</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="title">Title</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {(kind === "notes" || kind === "archived") && (
          <Button size="sm" onClick={onNew} aria-label="New note">
            <Plus className="size-4" strokeWidth={1.5} />
            New
          </Button>
        )}
      </header>
      <div className="flex shrink-0 items-center gap-1.5 border-b p-2">
        <div className="relative flex-1">
          <Search aria-hidden className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} />
          <Input
            type="search"
            aria-label="Search notes"
            placeholder="Search…"
            className="pl-8"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
          />
        </div>
        {kind !== "shared" && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant={s.searchScope === "view" ? "ghost" : "secondary"} size="icon" aria-label="Search scope" title="Search scope">
                <ListFilter className="size-4" strokeWidth={1.5} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup value={s.searchScope} onValueChange={(v) => updateSettings({ searchScope: v as SearchScope })}>
                <DropdownMenuRadioItem value="view">This view</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="archived">Notes and Archived</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="all">Notes, Archived, and Trash</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex flex-col gap-3 p-3">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : empty ? (
          <div className="flex flex-col items-start gap-3 p-4">
            <p className="text-muted-foreground">
              {query ? `No ${kind === "priority" ? "tasks" : "notes"} match your search.` : EMPTY[kind]}
            </p>
            {kind === "notes" && !query && (
              <Button size="sm" onClick={onNew}>
                Write your first note
              </Button>
            )}
          </div>
        ) : kind === "priority" ? (
          levels.map(([p, list], i) => (
            <Fragment key={p}>
              <h3 className={cn(heading(i), "flex items-center gap-1.5")}>
                <Flag aria-hidden className={cn("size-3.5", FLAG_COLOR[p])} strokeWidth={1.5} />
                Priority {p}
              </h3>
              <ul>
                {list.map((t) => (
                  <TaskRow
                    key={`${t.note.id}:${t.task.line}`}
                    t={t}
                    s={s}
                    selected={t.note.id === selectedId}
                    onSelect={() => onSelect(t.note.id)}
                  />
                ))}
              </ul>
            </Fragment>
          ))
        ) : (
          sections.map(([label, list], i) => (
            <Fragment key={label}>
              {sections.length > 1 && <h3 className={heading(i)}>{label}</h3>}
              <ul>{rows(list)}</ul>
            </Fragment>
          ))
        )}
      </div>
    </div>
  );
}
