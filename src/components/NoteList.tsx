import { ArrowUpDown, ListFilter, Menu, Pin, Plus, Search } from "lucide-react";
import { listPreview, listTitle, type NoteView } from "../../shared/note";
import { placeOf, store, type SearchScope, type SortKey, type ViewKind } from "@/lib/store";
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
  archived: "Archived",
  trash: "Trash",
  shared: "Shared with me",
};

const EMPTY: Record<ViewKind, string> = {
  notes: "No notes yet.",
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

export function NoteList({
  kind,
  notes,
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
  loading: boolean;
  selectedId: string | null;
  query: string;
  s: Settings;
  onQuery: (q: string) => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onMenu: () => void;
}) {
  const grouped = (kind === "notes" || kind === "archived") && notes.some((n) => n.pinned) && notes.some((n) => !n.pinned);
  const pinned = grouped ? notes.filter((n) => n.pinned) : [];
  const rest = grouped ? notes.filter((n) => !n.pinned) : notes;

  const rows = (list: NoteView[]) =>
    list.map((v) => <Row key={v.id} v={v} kind={kind} s={s} selected={v.id === selectedId} onSelect={() => onSelect(v.id)} />);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-10 shrink-0 items-center gap-1.5 border-b px-3">
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu" onClick={onMenu}>
          <Menu className="size-4" strokeWidth={1.5} />
        </Button>
        <h2 className="flex-1 truncate text-sm font-semibold">{TITLES[kind]}</h2>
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
        {kind !== "shared" && kind !== "trash" && (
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
        ) : notes.length === 0 ? (
          <div className="flex flex-col items-start gap-3 p-4">
            <p className="text-muted-foreground">{query ? "No notes match your search." : EMPTY[kind]}</p>
            {kind === "notes" && !query && (
              <Button size="sm" onClick={onNew}>
                Write your first note
              </Button>
            )}
          </div>
        ) : (
          <>
            {grouped && <h3 className="px-3 pb-1 pt-2 text-xs font-medium text-muted-foreground">Pinned</h3>}
            <ul>{rows(pinned)}</ul>
            {grouped && <h3 className="px-3 pb-1 pt-3 text-xs font-medium text-muted-foreground">Notes</h3>}
            <ul>{rows(rest)}</ul>
          </>
        )}
      </div>
    </div>
  );
}
