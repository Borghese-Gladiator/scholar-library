import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Menu } from "lucide-react";
import { addDays, completeTask, datesIn } from "../../shared/text";
import { taskChips } from "../../shared/tasks";
import { store } from "@/lib/store";
import { allTasks, dueToday, today, upcoming, type TaskRow, type TaskViewKind } from "@/lib/tasks";
import { useStoreVersion } from "@/lib/hooks";
import { retryTodoist, todoist } from "@/lib/sync";
import { updateSettings, useSettings, type Settings } from "@/lib/settings";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type ViewProps = { onMenu: () => void; onOpen: (t: TaskRow) => void };

const ANY = "*";
const CLEAR: Partial<Settings> = { taskPriority: "any", taskLabel: "", taskStatus: "open" };
const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const dayLabel = (d: string) => new Date(`${d}T00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const keyOf = (t: TaskRow) => `${t.noteId}:${t.line}`;

function Filter({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <span aria-hidden className="text-xs text-muted-foreground">
        {label}
      </span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger size="sm" aria-label={label} className="min-w-20 px-2.5 data-[size=sm]:h-7">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([v, text]) => (
            <SelectItem key={v} value={v}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function Header({ title, onMenu, children }: { title: string; onMenu: () => void; children?: ReactNode }) {
  return (
    <header className="flex h-10 shrink-0 items-center gap-1.5 border-b px-3">
      <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu" onClick={onMenu}>
        <Menu className="size-4" strokeWidth={1.5} />
      </Button>
      <h2 className="flex-1 truncate text-sm font-semibold">{title}</h2>
      {children}
    </header>
  );
}

function TaskItem({ t, onOpen }: { t: TaskRow; onOpen: (t: TaskRow) => void }) {
  const tick = () => {
    const body = store.text(t.noteId, "body")?.toString();
    const next = body == null ? null : completeTask(body, t.line, today());
    if (next != null) store.setText(t.noteId, "body", next);
  };
  return (
    <li className="flex h-8 items-center gap-2 border-b px-3 hover:bg-accent">
      <input type="checkbox" aria-label={t.text} checked={t.done} onChange={tick} className="size-3.5 shrink-0 accent-primary" />
      <button type="button" onClick={() => onOpen(t)} className="flex h-full min-w-0 flex-1 items-center gap-1.5 text-left">
        <span className={cn("truncate text-sm", t.done && "text-muted-foreground line-through")}>{t.text}</span>
        <span className="flex shrink-0 items-center">
          {taskChips(t).map((c, i) => (
            <span key={i} className={cn("sl-chip", c.overdue && "sl-chip-overdue")}>
              {c.text}
            </span>
          ))}
        </span>
        <span className="ml-auto max-w-48 shrink-0 truncate pl-3 text-xs text-muted-foreground">{t.note}</span>
      </button>
    </li>
  );
}

function Today({ onMenu, onOpen }: ViewProps) {
  const s = useSettings();
  const due = dueToday(s.titleSource);
  const labels = [...new Set([...due.flatMap((t) => t.labels), ...(s.taskLabel ? [s.taskLabel] : [])])].sort();
  const shown = due.filter(
    (t) =>
      t.done === (s.taskStatus === "done") &&
      (s.taskPriority === "any" || String(t.priority) === s.taskPriority) &&
      (!s.taskLabel || t.labels.includes(s.taskLabel)),
  );
  const filtered = s.taskPriority !== "any" || !!s.taskLabel || s.taskStatus !== "open";

  return (
    <>
      <Header title="Today" onMenu={onMenu} />
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b px-3 py-2">
        <Filter
          label="Priority"
          value={s.taskPriority}
          options={[["any", "Any"], ["1", "P1"], ["2", "P2"], ["3", "P3"]]}
          onChange={(v) => updateSettings({ taskPriority: v as Settings["taskPriority"] })}
        />
        <Filter
          label="Label"
          value={s.taskLabel || ANY}
          options={[[ANY, "Any"], ...labels.map((l): [string, string] => [l, l])]}
          onChange={(v) => updateSettings({ taskLabel: v === ANY ? "" : v })}
        />
        <Filter
          label="Status"
          value={s.taskStatus}
          options={[["open", "Open"], ["done", "Done"]]}
          onChange={(v) => updateSettings({ taskStatus: v as Settings["taskStatus"] })}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {shown.length === 0 ? (
          <div className="flex flex-col items-start gap-3 p-4">
            <p className="text-muted-foreground">{filtered ? "No tasks match the filters." : "Nothing is due today."}</p>
            {filtered && (
              <Button size="sm" variant="outline" onClick={() => updateSettings(CLEAR)}>
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          <ul aria-label="Tasks">
            {shown.map((t) => (
              <TaskItem key={keyOf(t)} t={t} onOpen={onOpen} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function Upcoming({ onMenu, onOpen }: ViewProps) {
  const s = useSettings();
  const days = new Map<string, TaskRow[]>();
  for (const t of upcoming(s.titleSource)) days.set(t.date!, [...(days.get(t.date!) ?? []), t]);

  return (
    <>
      <Header title="Upcoming" onMenu={onMenu} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {days.size === 0 ? (
          <p className="p-4 text-muted-foreground">Nothing is due in the next 14 days.</p>
        ) : (
          [...days].map(([d, list]) => (
            <section key={d} aria-labelledby={`day-${d}`}>
              <h3 id={`day-${d}`} className="border-b px-3 pb-1.5 pt-4 text-xs font-medium text-muted-foreground">
                {dayLabel(d)}
              </h3>
              <ul aria-label={dayLabel(d)}>
                {list.map((t) => (
                  <TaskItem key={keyOf(t)} t={t} onOpen={onOpen} />
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </>
  );
}

function Calendar({ onMenu, onOpen }: ViewProps) {
  const s = useSettings();
  const now = today();
  const [month, setMonth] = useState(() => `${now.slice(0, 7)}-01`);
  const [pick, setPick] = useState<string | null>(null);
  const [y, m] = month.split("-").map(Number);
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const days = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => addDays(month, i));
  const byDay = new Map<string, TaskRow[]>();
  for (const t of allTasks(s.titleSource)) for (const d of datesIn(t, month, days[days.length - 1])) byDay.set(d, [...(byDay.get(d) ?? []), t]);
  const go = (to: string) => {
    setMonth(to);
    setPick(null);
  };
  const shift = (n: number) => go(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10));
  const picked = pick ? (byDay.get(pick) ?? []) : [];

  return (
    <>
      <Header title={new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })} onMenu={onMenu}>
        <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => shift(-1)}>
          <ChevronLeft className="size-4" strokeWidth={1.5} />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => shift(1)}>
          <ChevronRight className="size-4" strokeWidth={1.5} />
        </Button>
        <Button variant="outline" size="sm" onClick={() => go(`${now.slice(0, 7)}-01`)}>
          Today
        </Button>
      </Header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div aria-hidden className="grid shrink-0 grid-cols-7 border-b text-xs text-muted-foreground">
          {WEEK.map((w) => (
            <div key={w} className="px-2 py-1 text-center md:text-left">
              {w}
            </div>
          ))}
        </div>
        <div className="grid shrink-0 grid-cols-7 md:flex-1 md:auto-rows-fr">
          {Array.from({ length: lead }, (_, i) => (
            <div key={`lead-${i}`} className="border-b border-r" />
          ))}
          {days.map((d) => {
            const list = byDay.get(d) ?? [];
            return (
              <div
                key={d}
                role="group"
                aria-label={dayLabel(d)}
                aria-current={d === now ? "date" : undefined}
                data-date={d}
                className="flex min-w-0 flex-col border-b border-r md:min-h-24 md:p-1"
              >
                <button
                  type="button"
                  aria-label={list.length ? `${dayLabel(d)}, ${list.length} ${list.length === 1 ? "task" : "tasks"}` : dayLabel(d)}
                  aria-pressed={pick === d}
                  onClick={() => setPick(d)}
                  className={cn(
                    "flex h-11 w-full flex-col items-center justify-center gap-1 md:h-auto md:items-start",
                    pick === d && "bg-accent md:bg-transparent",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-5 items-center justify-center rounded-full text-xs tabular-nums",
                      d === now && "bg-primary font-medium text-primary-foreground",
                    )}
                  >
                    {Number(d.slice(8))}
                  </span>
                  <span aria-hidden className={cn("size-1 rounded-full md:hidden", list.length ? "bg-primary" : "bg-transparent")} />
                </button>
                <ul className="hidden min-w-0 md:block">
                  {list.map((t) => (
                    <li key={keyOf(t)}>
                      <button
                        type="button"
                        onClick={() => onOpen(t)}
                        className="block w-full truncate rounded-sm px-1 text-left text-xs leading-5 hover:bg-accent"
                      >
                        {t.text}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          {Array.from({ length: (7 - ((lead + days.length) % 7)) % 7 }, (_, i) => (
            <div key={`trail-${i}`} className="border-b border-r" />
          ))}
        </div>
        <div className="md:hidden">
          {pick ? (
            <section aria-labelledby="picked-day">
              <h3 id="picked-day" className="border-b px-3 pb-1.5 pt-4 text-xs font-medium text-muted-foreground">
                {dayLabel(pick)}
              </h3>
              {picked.length ? (
                <ul aria-label={dayLabel(pick)}>
                  {picked.map((t) => (
                    <li key={keyOf(t)}>
                      <button type="button" onClick={() => onOpen(t)} className="flex h-11 w-full items-center gap-2 border-b px-3 text-left">
                        <span className="truncate text-sm">{t.text}</span>
                        <span className="ml-auto max-w-32 shrink-0 truncate text-xs text-muted-foreground">{t.note}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="p-3 text-muted-foreground">No tasks on this day.</p>
              )}
            </section>
          ) : (
            <p className="p-3 text-muted-foreground">Tap a day to see its tasks.</p>
          )}
        </div>
      </div>
    </>
  );
}

function Todoist({ onMenu }: ViewProps) {
  const { status, tasks } = todoist;
  return (
    <>
      <Header title="Todoist" onMenu={onMenu} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {status === "loading" ? (
          <p className="p-4 text-muted-foreground" aria-busy>
            Loading tasks…
          </p>
        ) : status === "off" ? (
          <p className="p-4 text-muted-foreground">Todoist is not set up.</p>
        ) : status === "error" ? (
          <div role="alert" className="flex flex-col items-start gap-3 p-4">
            <p className="text-muted-foreground">Could not load the Todoist tasks.</p>
            <Button size="sm" variant="outline" onClick={retryTodoist}>
              Retry
            </Button>
          </div>
        ) : tasks.length === 0 ? (
          <p className="p-4 text-muted-foreground">No tasks in this Todoist project.</p>
        ) : (
          <ul aria-label="Todoist tasks">
            {tasks.map((t) => (
              <li key={t.id} className="flex h-8 items-center gap-1.5 border-b px-3">
                <span className="truncate text-sm">{t.content}</span>
                <span className="flex shrink-0 items-center">
                  {t.due && <span className="sl-chip">{t.due.date.replace("T", " ").slice(0, 16)}</span>}
                  {t.labels.map((l) => (
                    <span key={l} className="sl-chip">
                      #{l}
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

const VIEWS = { today: Today, upcoming: Upcoming, calendar: Calendar, todoist: Todoist };

export function TasksView({ kind, ...props }: ViewProps & { kind: TaskViewKind }) {
  useStoreVersion();
  const View = VIEWS[kind];
  return (
    <div className="flex h-full min-h-0 flex-col">
      <View {...props} />
    </div>
  );
}
