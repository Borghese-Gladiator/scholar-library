import { listTitle, type TitleSource } from "../../shared/note";
import { compareTasks, localNow, parseTasks, type Task } from "../../shared/tasks";
import { placeOf, store } from "./store";

export type TaskViewKind = "today";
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
