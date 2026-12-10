import { Menu } from "lucide-react";
import { completeTask } from "../../shared/text";
import { taskChips } from "../../shared/tasks";
import { store } from "@/lib/store";
import { dueToday, today, type TaskRow } from "@/lib/tasks";
import { useStoreVersion } from "@/lib/hooks";
import { updateSettings, useSettings, type Settings } from "@/lib/settings";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const ANY = "*";
const CLEAR: Partial<Settings> = { taskPriority: "any", taskLabel: "", taskStatus: "open" };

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

export function TasksView({ onMenu, onOpen }: { onMenu: () => void; onOpen: (t: TaskRow) => void }) {
  useStoreVersion();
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

  const tick = (t: TaskRow) => {
    const body = store.text(t.noteId, "body")?.toString();
    const next = body == null ? null : completeTask(body, t.line, today());
    if (next != null) store.setText(t.noteId, "body", next);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-10 shrink-0 items-center gap-1.5 border-b px-3">
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu" onClick={onMenu}>
          <Menu className="size-4" strokeWidth={1.5} />
        </Button>
        <h2 className="flex-1 truncate text-sm font-semibold">Today</h2>
      </header>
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
              <li key={`${t.noteId}:${t.line}`} className="flex h-8 items-center gap-2 border-b px-3 hover:bg-accent">
                <input
                  type="checkbox"
                  aria-label={t.text}
                  checked={t.done}
                  onChange={() => tick(t)}
                  className="size-3.5 shrink-0 accent-primary"
                />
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
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
