import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, CalendarCheck, CalendarDays, CalendarRange, Download, FileText, Flag, Plus, Settings as SettingsIcon, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { api, whoami } from "@/lib/api";
import { exportAll } from "@/lib/backup";
import { startSync, syncNow } from "@/lib/sync";
import { placeOf, store, type User, type ViewKind } from "@/lib/store";
import { isTaskView, type TaskRow, type TaskViewKind } from "@/lib/tasks";
import { focusTitleFor, useStoreVersion } from "@/lib/hooks";
import { getSettings, updateSettings, useSettings } from "@/lib/settings";
import { enablePush, planReminders } from "@/lib/push";
import { Sidebar } from "@/components/Sidebar";
import { NoteList } from "@/components/NoteList";
import { NotePane } from "@/components/NotePane";
import { TasksView } from "@/components/TasksView";
import { Login } from "@/components/Login";
import { ConfirmDialog, HistoryDialog, SettingsDialog } from "@/components/Dialogs";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/sonner";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

type Boot = { s: "loading" } | { s: "login"; note?: string } | { s: "ready"; user: User } | { s: "error"; msg: string };

let started = false;

const urlNote = (() => {
  const url = new URL(location.href);
  const id = url.searchParams.get("note");
  if (id) {
    url.searchParams.delete("note");
    history.replaceState(history.state, "", url);
  }
  return id;
})();

function startNote() {
  const v = store.viewById(urlNote);
  if (!v || v.purged) return null;
  return { id: v.id, kind: store.own.has(v.id) ? placeOf(v) : ("shared" as const) };
}

async function open(user: User) {
  await store.init(user);
  if (getSettings().notify) void enablePush(false);
  if (!started) {
    started = true;
    startSync();
  } else {
    void syncNow();
  }
}

export default function App() {
  const [boot, setBoot] = useState<Boot>({ s: "loading" });

  const enter = useCallback(async (user: User) => {
    try {
      localStorage.setItem("folio:user", JSON.stringify(user));
    } catch {
      /* ignore */
    }
    await open(user);
    setBoot({ s: "ready", user });
  }, []);

  useEffect(() => {
    void (async () => {
      let cached: User | null = null;
      try {
        cached = JSON.parse(localStorage.getItem("folio:user") ?? "null");
      } catch {
        /* ignore */
      }
      try {
        const me = await whoami();
        if (me === "unauthorized") {
          if (cached) {
            store.authLost = true;
            await enter(cached);
            return;
          }
          setBoot({ s: "login" });
        } else {
          await enter(me);
        }
      } catch {
        if (cached) await enter(cached);
        else setBoot({ s: "error", msg: "Cannot reach the server. Connect once to sign in." });
      }
    })();
  }, [enter]);

  if (boot.s === "loading")
    return (
      <main className="flex min-h-dvh items-center justify-center text-muted-foreground" aria-busy>
        Loading…
      </main>
    );
  if (boot.s === "error")
    return (
      <main className="flex min-h-dvh items-center justify-center p-4 text-muted-foreground">{boot.msg}</main>
    );
  if (boot.s === "login")
    return (
      <>
        <Login onDone={(u) => void enter(u)} note={boot.note} />
        <Toaster />
      </>
    );

  const signOut = async (all: boolean) => {
    for (let i = 0; i < 25 && navigator.onLine && !store.authLost; i++) {
      await syncNow();
      await store.refreshPending();
      if (!store.pending) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    if (all) {
      try {
        await api.logoutAll();
      } catch {
        toast.error("Could not sign out all devices. Try again.");
        return;
      }
    } else {
      await api.logout().catch(() => {});
    }
    try {
      localStorage.removeItem("folio:user");
    } catch {
      /* ignore */
    }
    location.reload();
  };

  return (
    <>
      <Shell
        onSignOut={() => void signOut(false)}
        onSignOutAll={() => void signOut(true)}
        onReauth={() => setBoot({ s: "login", note: "Your session ended. Sign in to sync again. Your notes stay on this device." })}
      />
      <Toaster />
    </>
  );
}

function Shell({ onSignOut, onSignOutAll, onReauth }: { onSignOut: () => void; onSignOutAll: () => void; onReauth: () => void }) {
  const version = useStoreVersion();
  const s = useSettings();
  const [kind, setKind] = useState<ViewKind | TaskViewKind>(() => startNote()?.kind ?? "notes");
  const [query, setQuery] = useState("");
  const [jump, setJump] = useState<{ id: string; line: number } | null>(null);
  const [selected, setSelectedRaw] = useState<string | null>(() => {
    const start = startNote();
    if (start) return start.id;
    try {
      return sessionStorage.getItem("folio:selected");
    } catch {
      return null;
    }
  });
  const setSelected = useCallback((id: string | null) => {
    setSelectedRaw(id);
    setJump(null);
    try {
      if (id) sessionStorage.setItem("folio:selected", id);
      else sessionStorage.removeItem("folio:selected");
    } catch {
      /* ignore */
    }
  }, []);
  const [menu, setMenu] = useState(false);
  const [settings, setSettings] = useState(false);
  const [history, setHistory] = useState<string | null>(null);
  const [purge, setPurge] = useState<null | "one" | "all">(null);
  const [palette, setPalette] = useState(false);
  const [mobileDetail, setMobileDetail] = useState(() => !!startNote());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => (s.notify ? planReminders() : undefined), [version, s.notify]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const tasks = kind === "priority" ? store.priorityTasks(query) : [];
  const notes = kind === "priority" || isTaskView(kind) ? [] : store.select(kind, query, s.sort, s.titleSource, s.searchScope);
  const ids = kind === "priority" ? tasks.map((t) => t.note.id) : notes.map((n) => n.id);
  const current = selected && ids.includes(selected) ? selected : null;
  const desktopId = current ?? ids[0] ?? null;
  const detailId = mobileDetail ? current : desktopId;

  const openTask = (t: TaskRow) => {
    setKind("notes");
    setQuery("");
    setSelected(t.noteId);
    setJump({ id: t.noteId, line: t.line });
    setMobileDetail(true);
  };

  const pick = (k: ViewKind | TaskViewKind) => {
    setKind(k);
    setSelected(null);
    setMobileDetail(false);
    setMenu(false);
  };

  const newNote = useCallback(() => {
    const id = store.createNote();
    setKind("notes");
    setQuery("");
    setSelected(id);
    setMobileDetail(true);
    focusTitleFor.id = id;
  }, []);

  const after = () => {
    setSelected(null);
    setMobileDetail(false);
  };

  const trashed = useMemo(() => store.select("trash", "", "edited", "field"), [store.version]);

  const commands: { label: string; Icon: typeof FileText; run: () => void }[] = [
    { label: "New note", Icon: Plus, run: newNote },
    { label: "Go to Notes", Icon: FileText, run: () => pick("notes") },
    { label: "Go to Priority", Icon: Flag, run: () => pick("priority") },
    { label: "Go to Archived", Icon: Archive, run: () => pick("archived") },
    { label: "Go to Trash", Icon: Trash2, run: () => pick("trash") },
    { label: "Go to Shared with me", Icon: Users, run: () => pick("shared") },
    { label: "Go to Today", Icon: CalendarCheck, run: () => pick("today") },
    { label: "Go to Upcoming", Icon: CalendarRange, run: () => pick("upcoming") },
    { label: "Go to Calendar", Icon: CalendarDays, run: () => pick("calendar") },
    { label: "Export all notes", Icon: Download, run: () => void exportAll() },
    { label: "Settings", Icon: SettingsIcon, run: () => setSettings(true) },
  ];

  return (
    <div className="flex h-dvh overflow-hidden">
      <aside className="hidden w-56 shrink-0 border-r md:block">
        <Sidebar kind={kind} onPick={pick} onSettings={() => setSettings(true)} onSignOut={onSignOut} onReauth={onReauth} />
      </aside>
      <Sheet open={menu} onOpenChange={setMenu}>
        <SheetContent side="left" className="w-64 p-0">
          <SheetTitle className="sr-only">Views</SheetTitle>
          <Sidebar kind={kind} onPick={pick} onSettings={() => setSettings(true)} onSignOut={onSignOut} onReauth={onReauth} />
        </SheetContent>
      </Sheet>

      {isTaskView(kind) ? (
        <main className="min-w-0 flex-1">
          <TasksView kind={kind} onMenu={() => setMenu(true)} onOpen={openTask} />
        </main>
      ) : (
        <>
          <section
            aria-label="Note list"
            className={`${mobileDetail ? "hidden md:block" : "block"} w-full shrink-0 border-r md:w-80`}
          >
            <NoteList
              kind={kind}
              notes={notes}
              tasks={tasks}
              loading={loading}
              selectedId={detailId}
              query={query}
              s={s}
              onQuery={setQuery}
              onSelect={(id) => {
                setSelected(id);
                setMobileDetail(true);
              }}
              onNew={newNote}
              onMenu={() => setMenu(true)}
            />
            {kind === "trash" && trashed.length > 0 && (
              <div className="border-t p-2">
                <button
                  type="button"
                  className="h-7 w-full rounded-md text-sm text-destructive hover:bg-accent"
                  onClick={() => setPurge("all")}
                >
                  Empty trash
                </button>
              </div>
            )}
          </section>

          <main className={`${mobileDetail ? "block" : "hidden md:block"} min-w-0 flex-1`}>
            {detailId ? (
              <NotePane
                key={detailId}
                id={detailId}
                titleFromBody={s.titleSource === "firstLine"}
                onBack={() => setMobileDetail(false)}
                onHistory={() => setHistory(detailId)}
                onAfter={after}
                onConfirmPurge={() => setPurge("one")}
                cursorLine={jump?.id === detailId ? jump.line : undefined}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-muted-foreground">Select a note.</div>
            )}
          </main>
        </>
      )}

      <SettingsDialog open={settings} onClose={() => setSettings(false)} onSignOutAll={onSignOutAll} />
      <HistoryDialog id={history} onClose={() => setHistory(null)} />
      <ConfirmDialog
        open={purge !== null}
        title={purge === "all" ? "Empty trash?" : "Delete this note for good?"}
        body="The note leaves every device. The server keeps the data for 30 days, in case a late offline edit arrives."
        action="Delete for good"
        onClose={() => setPurge(null)}
        onConfirm={() => {
          const ids = purge === "all" ? trashed.map((n) => n.id) : detailId ? [detailId] : [];
          for (const id of ids) store.setFlag(id, "purged", true);
          after();
          toast(ids.length === 1 ? "Note deleted." : `${ids.length} notes deleted.`);
        }}
      />
      <CommandDialog open={palette} onOpenChange={setPalette}>
        <CommandInput placeholder="Type a command…" />
        <CommandList>
          <CommandEmpty>No command found.</CommandEmpty>
          <CommandGroup heading="Actions">
            {commands.map(({ label, Icon, run }) => (
              <CommandItem
                key={label}
                onSelect={() => {
                  setPalette(false);
                  run();
                }}
              >
                <Icon className="size-4" strokeWidth={1.5} />
                {label}
              </CommandItem>
            ))}
            {(["dark", "light"] as const).map((t) => (
              <CommandItem
                key={t}
                onSelect={() => {
                  setPalette(false);
                  updateSettings({ theme: t });
                }}
              >
                Theme: {t}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </div>
  );
}
