import { listTitle, type TitleSource } from "../../shared/note";
import { compareTasks, localNow, parseTasks, type Task } from "../../shared/tasks";
import { addDays } from "../../shared/text";
import { placeOf, store } from "./store";

export const TASK_VIEWS = ["today", "upcoming", "calendar", "todoist"] as const;
export type TaskViewKind = (typeof TASK_VIEWS)[number];
export const isTaskView = (k: string): k is TaskViewKind => (TASK_VIEWS as readonly string[]).includes(k);
export type TaskRow = Task & { noteId: string; note: string };

export const today = () => localNow().slice(0, 10);

export function allTasks(source: TitleSource = "field"): TaskRow[] {
  const out: TaskRow[] = [];
  for (const [id, e] of store.own) {
    const v = store.viewById(id);
    if (!v || v.purged || placeOf(v) !== "notes") continue;
    e.tasks ??= parseTasks(v.body);
    const note = listTitle(v.title, v.body, source);
    for (const t of e.tasks) out.push({ ...t, noteId: id, note });
  }
  return out.sort(compareTasks);
}

export function dueToday(source?: TitleSource) {
  const day = today();
  return allTasks(source).filter((t) => !!t.date && t.date <= day);
}

export function upcoming(source?: TitleSource) {
  const from = today();
  const to = addDays(from, 13);
  return allTasks(source).filter((t) => !t.done && !!t.date && t.date >= from && t.date <= to);
}
