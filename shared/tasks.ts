export type Priority = 1 | 2 | 3;

export type Repeat = { every: number; unit: "day" | "week" | "month" | "year" | "weekday" };

export type Task = {
  line: number;
  text: string;
  done: boolean;
  date: string | null;
  time: string | null;
  repeat: Repeat | null;
  priority: Priority | null;
  labels: string[];
};

const LINE = /^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\](?:\s+(.*))?$/;
export const DUE =
  /(^|\s)@(\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]))(?: +((?:[01]\d|2[0-3]):[0-5]\d))?(?: +every(?: +([1-9]\d{0,2}))? +(weekday|day|week|month|year)s?)?(?=\s|$)/i;
const PRIORITY = /(^|\s)!([123])(?=\s|$)/;
const FENCE = /^\s{0,3}(```|~~~)/;
const LABEL = /(^|\s)#(\p{L}[\p{L}\p{N}_-]*)(?=\s|$)/gu;

export const stripTokens = (s: string) => s.replace(DUE, "").replace(PRIORITY, "").replace(LABEL, "");

export function parseTask(line: string, n = 0): Task | null {
  const m = LINE.exec(line);
  if (!m) return null;
  const body = m[2] ?? "";
  const due = DUE.exec(body);
  const pri = PRIORITY.exec(body);
  return {
    line: n,
    text: stripTokens(body).replace(/\s+/g, " ").trim(),
    done: m[1] !== " ",
    date: due?.[2] ?? null,
    time: due?.[3] ?? null,
    repeat: due?.[5] ? { every: Number(due[4] ?? 1), unit: due[5].toLowerCase() as Repeat["unit"] } : null,
    priority: pri ? (Number(pri[2]) as Priority) : null,
    labels: [...body.matchAll(LABEL)].map((l) => l[2]),
  };
}

export function parseTasks(body: string): Task[] {
  let fence: string | null = null;
  return body.split("\n").flatMap((l, i) => {
    const f = FENCE.exec(l);
    if (f) {
      if (fence === null) fence = f[1];
      else if (fence === f[1]) fence = null;
      return [];
    }
    return fence ? [] : (parseTask(l, i) ?? []);
  });
}

export const hasUrgent = (tasks: Task[]) => tasks.some((t) => !t.done && t.priority === 1);

export const repeatText = ({ every, unit }: Repeat) => (every === 1 ? `every ${unit}` : `every ${every} ${unit}s`);

export function localNow(d = new Date()) {
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export const isOverdue = (t: Task, now = localNow()) =>
  !t.done && !!t.date && (t.time ? `${t.date} ${t.time}` < now : t.date < now.slice(0, 10));

const sortKey = (t: Task) => `${t.date ?? "~"} ${t.priority ?? 4} ${t.time ?? "~"}`;
export const compareTasks = (a: Task, b: Task) => (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0);

export function taskChips(t: Task, now = localNow()) {
  const out: { text: string; overdue: boolean; pri?: Priority }[] = [];
  if (t.date) out.push({ text: t.time ? `${t.date} ${t.time}` : t.date, overdue: isOverdue(t, now) });
  if (t.repeat) out.push({ text: repeatText(t.repeat), overdue: false });
  if (t.priority) out.push({ text: `P${t.priority}`, overdue: false, pri: t.priority });
  for (const l of t.labels) out.push({ text: `#${l}`, overdue: false });
  return out;
}
